-- Lumi — denúncias com alguém para ler.
--
-- Antes: report_circle_content gravava em circle_reports e ninguém ficava sabendo. Agora quem modera (tabela
-- `moderators`, preenchida só pelo SQL Editor) recebe um push pela edge function notify-circle-events e vê a
-- lista em Configurações > Denúncias, onde pode apagar o pedido denunciado ou só marcar como vista.
--
--   moderators            quem modera; fechada para o cliente
--   circle_reports        + pushed_at (push enviado) e reviewed_at (já vista)
--   my_moderation()       a pessoa modera? quantas denúncias abertas? (para mostrar a entrada no app)
--   open_reports()        denúncias abertas, com o texto do pedido denunciado
--   resolve_report()      marca como vista e, se pedido, apaga o pedido de oração denunciado
--
-- O texto do pedido só aparece para quem modera se ele foi denunciado. Quem denunciou não é mostrado.

create table if not exists public.moderators (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.moderators enable row level security;
revoke all on public.moderators from anon, authenticated;

alter table public.circle_reports add column if not exists pushed_at timestamptz;
alter table public.circle_reports add column if not exists reviewed_at timestamptz;
create index if not exists circle_reports_open_idx on public.circle_reports (created_at) where reviewed_at is null;

create or replace function public.is_moderator(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.moderators m where m.user_id = p_user_id);
$$;

create or replace function public.my_moderation()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not public.is_moderator(auth.uid()) then
    return jsonb_build_object('is_moderator', false, 'open_count', 0);
  end if;
  return jsonb_build_object(
    'is_moderator', true,
    'open_count', (select count(*) from public.circle_reports r where r.reviewed_at is null)
  );
end;
$$;

create or replace function public.open_reports()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not public.is_moderator(auth.uid()) then raise exception 'forbidden'; end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', x.id,
        'created_at', x.created_at,
        'kind', case when x.request_id is null then 'person' else 'request' end,
        'circle_name', x.circle_name,
        'reported_name', x.reported_name,
        'request_body', x.request_body
      )
      order by x.created_at
    )
    from (
      select r.id, r.created_at, r.request_id, c.name as circle_name,
             p.display_name as reported_name, pr.body as request_body
      from public.circle_reports r
      left join public.prayer_requests pr on pr.id = r.request_id and pr.circle_id = r.circle_id
      left join public.circles c on c.id = r.circle_id
      -- No pedido, vale quem escreveu; o id que o app mandou só serve para denúncia de pessoa.
      left join public.profiles p
        on p.id = case when r.request_id is null then r.reported_user_id else pr.author_id end
      where r.reviewed_at is null
      order by r.created_at
      limit 50
    ) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.resolve_report(p_report_id uuid, p_delete_request boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_report public.circle_reports;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not public.is_moderator(auth.uid()) then raise exception 'forbidden'; end if;

  select * into v_report from public.circle_reports where id = p_report_id for update;
  if not found then raise exception 'not_found'; end if;

  if coalesce(p_delete_request, false) and v_report.request_id is not null then
    delete from public.prayer_requests
    where id = v_report.request_id and circle_id = v_report.circle_id;
    -- As outras denúncias do mesmo pedido se resolvem junto.
    update public.circle_reports set reviewed_at = now()
    where request_id = v_report.request_id and reviewed_at is null;
  end if;

  update public.circle_reports set reviewed_at = now() where id = p_report_id and reviewed_at is null;
end;
$$;

-- Denunciar de novo a mesma coisa não cria outra linha (nem outro aviso), e há um teto por dia contra abuso.
create or replace function public.report_circle_content(
  p_circle_id uuid,
  p_request_id uuid,
  p_reported_user_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_circle_member(p_circle_id, v_user_id) then raise exception 'not_member'; end if;

  if exists (
    select 1 from public.circle_reports r
    where r.reporter_id = v_user_id
      and r.reviewed_at is null
      and r.circle_id = p_circle_id
      and r.request_id is not distinct from p_request_id
      and r.reported_user_id is not distinct from p_reported_user_id
  ) then
    return;
  end if;

  if (
    select count(*) from public.circle_reports r
    where r.reporter_id = v_user_id and r.created_at > now() - interval '1 day'
  ) >= 20 then
    raise exception 'rate_limited';
  end if;

  insert into public.circle_reports (reporter_id, circle_id, request_id, reported_user_id, reason)
  values (v_user_id, p_circle_id, p_request_id, p_reported_user_id, left(coalesce(p_reason, ''), 500));
end;
$$;

revoke execute on function public.is_moderator(uuid) from public, anon, authenticated;
do $$
declare
  v_signature text;
begin
  foreach v_signature in array array[
    'public.my_moderation()',
    'public.open_reports()',
    'public.resolve_report(uuid, boolean)',
    'public.report_circle_content(uuid, uuid, uuid, text)'
  ]
  loop
    execute format('revoke execute on function %s from public, anon', v_signature);
    execute format('grant execute on function %s to authenticated', v_signature);
  end loop;
end;
$$;
