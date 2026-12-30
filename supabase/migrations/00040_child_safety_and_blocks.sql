-- Lumi — segurança de crianças nos recursos sociais e bloqueio de pessoas.
--
-- A política para famílias do Google Play pede, em app com crianças: um adulto controla os recursos sociais
-- da criança e só ele os libera (ação de adulto). Aqui:
--   1. parental_controls: PIN do responsável (só o hash) e três chaves, todas DESLIGADAS por padrão para
--      a faixa 'kid': ver e participar de círculos, escrever para os outros, desafios com amigos.
--   2. As chaves valem por gatilho nas tabelas e por is_circle_member: nenhuma função (nem as antigas) escapa.
--   3. A criança não muda a própria faixa etária para fugir do controle (profiles aceita PATCH em age_range).
--   4. user_blocks: bloquear alguém esconde pedidos, torcidas, avisos e convites nos DOIS sentidos, sem avisar.
--
-- Não usa DROP nem DELETE (o conector do Supabase cancela): desbloquear marca unblocked_at.

-- ---------------------------------------------------------------------------
-- 1) Tabelas
-- ---------------------------------------------------------------------------
create table if not exists public.parental_controls (
  user_id uuid primary key references auth.users (id) on delete cascade,
  pin_hash text,
  circles_enabled boolean not null default false,
  sharing_enabled boolean not null default false,
  challenges_enabled boolean not null default false,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.user_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  unblocked_at timestamptz,
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create index if not exists user_blocks_blocked_idx on public.user_blocks (blocked_id);

alter table public.parental_controls enable row level security;
alter table public.user_blocks enable row level security;
revoke all on public.parental_controls, public.user_blocks from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2) Auxiliares internas
-- ---------------------------------------------------------------------------
-- Quem não é criança pode tudo; criança só o que o responsável ligou.
create or replace function public.kid_can(p_user_id uuid, p_feature text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select not exists (
    select 1 from public.profiles p where p.id = p_user_id and p.age_range = 'kid'
  )
  or exists (
    select 1 from public.parental_controls pc
    where pc.user_id = p_user_id and case p_feature
      when 'circles' then pc.circles_enabled
      when 'sharing' then pc.circles_enabled and pc.sharing_enabled
      when 'challenges' then pc.challenges_enabled
      else false end
  );
$$;

create or replace function public.is_blocked_pair(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.user_blocks b
    where b.unblocked_at is null
      and ((b.blocker_id = p_a and b.blocked_id = p_b) or (b.blocker_id = p_b and b.blocked_id = p_a))
  );
$$;

-- Toda leitura e ação de círculo passa por aqui: com os círculos desligados, a criança não participa.
create or replace function public.is_circle_member(p_circle_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.circle_members m
    where m.circle_id = p_circle_id and m.user_id = p_user_id
  ) and public.kid_can(p_user_id, 'circles');
$$;

-- ---------------------------------------------------------------------------
-- 3) Gatilhos
-- ---------------------------------------------------------------------------
-- Argumentos: recurso exigido e coluna com a pessoa que age.
create or replace function public.guard_kid_feature()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.kid_can((to_jsonb(new) ->> tg_argv[1])::uuid, tg_argv[0]) then
    raise exception 'parental_control';
  end if;
  return new;
end;
$$;

create trigger circles_guard_kid before insert on public.circles
  for each row execute function public.guard_kid_feature('sharing', 'owner_id');
create trigger circle_members_guard_kid before insert on public.circle_members
  for each row execute function public.guard_kid_feature('circles', 'user_id');
create trigger prayer_requests_guard_kid before insert on public.prayer_requests
  for each row execute function public.guard_kid_feature('sharing', 'author_id');
create trigger challenges_guard_kid before insert on public.challenges
  for each row when (new.scope = 'circle' and new.created_by is not null)
  execute function public.guard_kid_feature('sharing', 'created_by');
create trigger challenge_invites_guard_kid before insert on public.challenge_invites
  for each row execute function public.guard_kid_feature('challenges', 'inviter_id');
create trigger challenge_participants_guard_kid before insert on public.challenge_participants
  for each row execute function public.guard_kid_feature('challenges', 'user_id');

-- Aviso (e o push que sai dele) não chega a quem bloqueou, a quem foi bloqueado nem a criança com círculos
-- desligados. Descarta em silêncio: quem agiu não percebe o bloqueio.
create or replace function public.filter_circle_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.is_blocked_pair(new.actor_id, new.recipient_id)
     or not public.kid_can(new.recipient_id, 'circles') then
    return null;
  end if;
  return new;
end;
$$;

create trigger circle_events_filter before insert on public.circle_events
  for each row execute function public.filter_circle_event();

-- A faixa 'kid' só entra com consentimento e não sai pela própria conta (só pelo suporte, sem auth.uid()).
create or replace function public.guard_age_range()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or new.age_range is not distinct from old.age_range then
    return new;
  end if;
  if old.age_range = 'kid' then raise exception 'parental_control'; end if;
  if new.age_range = 'kid' and not exists (
    select 1 from public.parental_consents pc where pc.user_id = new.id
  ) then
    raise exception 'parental_consent_required';
  end if;
  return new;
end;
$$;

create trigger profiles_guard_age_range before update of age_range on public.profiles
  for each row execute function public.guard_age_range();

-- ---------------------------------------------------------------------------
-- 4) Controle dos pais
-- ---------------------------------------------------------------------------
create or replace function public.my_parental_controls()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  return jsonb_build_object(
    'is_kid', exists (select 1 from public.profiles p where p.id = v_user_id and p.age_range = 'kid'),
    'has_pin', exists (
      select 1 from public.parental_controls pc where pc.user_id = v_user_id and pc.pin_hash is not null
    ),
    'circles', public.kid_can(v_user_id, 'circles'),
    'sharing', public.kid_can(v_user_id, 'sharing'),
    'challenges', public.kid_can(v_user_id, 'challenges')
  );
end;
$$;

-- Erro volta no JSON, e não como exceção: uma exceção desfaria a contagem de tentativas.
-- A data de nascimento confirma que quem cria o PIN é adulto e NÃO é guardada.
create or replace function public.create_parental_pin(p_pin text, p_birth_date date)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_row public.parental_controls;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.parental_consents c where c.user_id = v_user_id) then
    raise exception 'parental_consent_required';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{6}$' or p_birth_date is null then
    raise exception 'invalid_input';
  end if;

  insert into public.parental_controls (user_id) values (v_user_id) on conflict do nothing;
  select * into v_row from public.parental_controls where user_id = v_user_id for update;

  if v_row.pin_hash is not null then return jsonb_build_object('ok', false, 'error', 'pin_exists'); end if;
  if v_row.locked_until > now() then return jsonb_build_object('ok', false, 'error', 'locked'); end if;

  if p_birth_date > (current_date - interval '18 years') or p_birth_date < (current_date - interval '120 years') then
    update public.parental_controls
    set failed_attempts = case when failed_attempts >= 4 then 0 else failed_attempts + 1 end,
        locked_until = case when failed_attempts >= 4 then now() + interval '15 minutes' end
    where user_id = v_user_id;
    return jsonb_build_object('ok', false, 'error', 'not_allowed');
  end if;

  update public.parental_controls
  set pin_hash = crypt(p_pin, gen_salt('bf', 8)), failed_attempts = 0, locked_until = null, updated_at = now()
  where user_id = v_user_id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.update_parental_controls(
  p_pin text,
  p_circles boolean,
  p_sharing boolean,
  p_challenges boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_row public.parental_controls;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if p_circles is null or p_sharing is null or p_challenges is null then raise exception 'invalid_input'; end if;

  select * into v_row from public.parental_controls where user_id = v_user_id for update;
  if v_row.pin_hash is null then return jsonb_build_object('ok', false, 'error', 'no_pin'); end if;
  if v_row.locked_until > now() then return jsonb_build_object('ok', false, 'error', 'locked'); end if;

  -- 5 erros seguidos: 15 minutos de espera.
  if p_pin is null or crypt(p_pin, v_row.pin_hash) <> v_row.pin_hash then
    update public.parental_controls
    set failed_attempts = case when failed_attempts >= 4 then 0 else failed_attempts + 1 end,
        locked_until = case when failed_attempts >= 4 then now() + interval '15 minutes' end
    where user_id = v_user_id;
    return jsonb_build_object('ok', false, 'error', 'wrong_pin');
  end if;

  update public.parental_controls
  set circles_enabled = p_circles,
      sharing_enabled = p_circles and p_sharing,
      challenges_enabled = p_challenges,
      failed_attempts = 0,
      locked_until = null,
      updated_at = now()
  where user_id = v_user_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5) Bloqueio de pessoas
-- ---------------------------------------------------------------------------
create or replace function public.block_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if p_user_id is null or p_user_id = v_user_id then raise exception 'forbidden'; end if;
  -- Só quem divide um círculo ou um desafio com a pessoa (não serve para testar ids alheios).
  if not exists (
    select 1 from public.circle_members a
    join public.circle_members b on b.circle_id = a.circle_id
    where a.user_id = v_user_id and b.user_id = p_user_id
  ) and not exists (
    select 1 from public.challenge_participants a
    join public.challenge_participants b on b.invite_id = a.invite_id
    where a.user_id = v_user_id and b.user_id = p_user_id
  ) then
    raise exception 'not_found';
  end if;

  insert into public.user_blocks (blocker_id, blocked_id)
  values (v_user_id, p_user_id)
  on conflict (blocker_id, blocked_id) do update set unblocked_at = null, created_at = now();
end;
$$;

create or replace function public.unblock_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  update public.user_blocks set unblocked_at = now()
  where blocker_id = auth.uid() and blocked_id = p_user_id and unblocked_at is null;
end;
$$;

create or replace function public.my_blocked_users()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', x.blocked_id, 'name', x.name) order by x.created_at desc)
    from (
      select b.blocked_id, b.created_at, coalesce(nullif(btrim(p.display_name), ''), '—') as name
      from public.user_blocks b
      left join public.profiles p on p.id = b.blocked_id
      where b.blocker_id = auth.uid() and b.unblocked_at is null
      order by b.created_at desc
      limit 200
    ) x
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- 6) Leituras e convites: versões mais recentes, com o bloqueio e o controle dos pais
-- ---------------------------------------------------------------------------
create or replace function public.circle_detail(p_circle_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_today date;
  v_result jsonb;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_circle_member(p_circle_id, v_user_id) then raise exception 'not_member'; end if;

  v_today := public.user_local_date(v_user_id);

  select jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'invite_code', c.invite_code,
    'my_role', me.role,
    -- Total COLETIVO dos últimos 7 dias (momentos distintos por pessoa e dia), sem nomes.
    'week_moments', (
      select count(*) from (
        select distinct s.user_id, (s.completed_at at time zone coalesce(p.timezone, 'America/Sao_Paulo'))::date as d
        from public.devotional_sessions s
        join public.circle_members m on m.user_id = s.user_id and m.circle_id = c.id
        join public.profiles p on p.id = s.user_id
        where s.completed_at >= now() - interval '7 days'
      ) x
    ),
    'cheers_received_today', (
      select count(*) from public.circle_cheers ch
      where ch.circle_id = c.id and ch.to_user = v_user_id and ch.day = v_today
        and not public.is_blocked_pair(v_user_id, ch.from_user)
    ),
    'members', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'user_id', m.user_id,
          'name', coalesce(nullif(btrim(p.display_name), ''), '—'),
          'role', m.role,
          'is_me', m.user_id = v_user_id,
          'blocked_by_me', exists (
            select 1 from public.user_blocks b
            where b.blocker_id = v_user_id and b.blocked_id = m.user_id and b.unblocked_at is null
          ),
          'did_today', coalesce(st.last_completed_date >= public.user_local_date(m.user_id), false),
          'cheered_by_me', exists (
            select 1 from public.circle_cheers ch
            where ch.circle_id = c.id and ch.from_user = v_user_id
              and ch.to_user = m.user_id and ch.day = v_today
          )
        )
        order by m.joined_at
      ), '[]'::jsonb)
      from public.circle_members m
      join public.profiles p on p.id = m.user_id
      left join public.streaks st on st.user_id = m.user_id
      where m.circle_id = c.id
    )
  )
  into v_result
  from public.circles c
  join public.circle_members me on me.circle_id = c.id and me.user_id = v_user_id
  where c.id = p_circle_id;

  return v_result;
end;
$$;

create or replace function public.list_prayer_requests(p_circle_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_circle_member(p_circle_id, v_user_id) then raise exception 'not_member'; end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'body', r.body,
        'author_id', r.author_id,
        'author_name', coalesce(nullif(btrim(p.display_name), ''), '—'),
        'is_mine', r.author_id = v_user_id,
        'prayed_count', (select count(*) from public.prayer_prayers pp where pp.request_id = r.id),
        'i_prayed', exists (
          select 1 from public.prayer_prayers pp
          where pp.request_id = r.id and pp.user_id = v_user_id
        ),
        'resolved', r.resolved_at is not null,
        'created_at', r.created_at
      )
      order by r.created_at desc
    )
    from (
      select * from public.prayer_requests q
      where q.circle_id = p_circle_id and q.created_at > now() - interval '60 days'
        and not public.is_blocked_pair(v_user_id, q.author_id)
      order by q.created_at desc
      limit 50
    ) r
    join public.profiles p on p.id = r.author_id
  ), '[]'::jsonb);
end;
$$;

create or replace function public.my_circle_events(p_limit integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 50);
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;

  return jsonb_build_object(
    'unread', (
      select count(*) from public.circle_events e
      where e.recipient_id = v_user_id and e.read_at is null
        and e.created_at > now() - interval '30 days'
        and public.is_circle_member(e.circle_id, v_user_id)
        and not public.is_blocked_pair(v_user_id, e.actor_id)
    ),
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', x.id,
          'kind', x.kind,
          'actor_name', coalesce(nullif(btrim(p.display_name), ''), '—'),
          'circle_id', x.circle_id,
          'circle_name', c.name,
          'snippet', case when r.body is null then null else left(r.body, 60) end,
          'read', x.read_at is not null,
          'created_at', x.created_at
        )
        order by x.created_at desc
      )
      from (
        select * from public.circle_events e
        where e.recipient_id = v_user_id and e.created_at > now() - interval '30 days'
          and public.is_circle_member(e.circle_id, v_user_id)
        and not public.is_blocked_pair(v_user_id, e.actor_id)
        order by e.created_at desc
        limit v_limit
      ) x
      left join public.profiles p on p.id = x.actor_id
      join public.circles c on c.id = x.circle_id
      left join public.prayer_requests r on r.id = x.request_id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.my_circles()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if not public.kid_can(v_user_id, 'circles') then return '[]'::jsonb; end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'role', me.role,
        'invite_code', c.invite_code,
        'member_count', (select count(*) from public.circle_members m where m.circle_id = c.id),
        'did_today_count', (
          select count(*)
          from public.circle_members m
          join public.streaks st on st.user_id = m.user_id
          where m.circle_id = c.id
            and st.last_completed_date >= public.user_local_date(m.user_id)
        )
      )
      order by c.created_at
    )
    from public.circle_members me
    join public.circles c on c.id = me.circle_id
    where me.user_id = v_user_id
  ), '[]'::jsonb);
end;
$$;

create or replace function public.challenge_invite_preview(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_row record;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if not public.kid_can(v_user_id, 'challenges') then raise exception 'parental_control'; end if;

  if (
    select count(*) from public.circle_join_attempts a
    where a.user_id = v_user_id and a.attempted_at > now() - interval '1 hour'
  ) >= 10 then
    raise exception 'too_many_attempts';
  end if;

  select i.id as invite_id, i.inviter_id, c.id as challenge_id, c.title, c.description, c.icon,
         c.target, c.window_days
  into v_row
  from public.challenge_invites i
  join public.challenges c on c.id = i.challenge_id
  where i.code = v_code and c.scope = 'personal' and c.archived_at is null
    and not public.is_blocked_pair(v_user_id, i.inviter_id);

  if v_row.invite_id is null then
    insert into public.circle_join_attempts (user_id) values (v_user_id);
    return null;
  end if;

  return jsonb_build_object(
    'challenge_id', v_row.challenge_id,
    'title', v_row.title,
    'description', v_row.description,
    'icon', v_row.icon,
    'target', v_row.target,
    'window_days', v_row.window_days,
    'inviter_name', coalesce(nullif(btrim((select pr.display_name from public.profiles pr where pr.id = v_row.inviter_id)), ''), '—'),
    'people', (select count(*) from public.challenge_participants p where p.invite_id = v_row.invite_id),
    'joined', exists (
      select 1 from public.challenge_participants p
      where p.invite_id = v_row.invite_id and p.user_id = v_user_id
    ),
    'already_active', exists (
      select 1 from public.user_challenges uc
      where uc.user_id = v_user_id and uc.challenge_id = v_row.challenge_id and uc.status = 'active'
    )
  );
end;
$$;

create or replace function public.accept_challenge_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_invite_id uuid;
  v_challenge_id uuid;
  v_window integer;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if not public.kid_can(v_user_id, 'challenges') then raise exception 'parental_control'; end if;
  -- Uma pessoa por vez: dois toques seguidos não passam dos limites.
  perform 1 from public.profiles pr where pr.id = v_user_id for update;

  if (
    select count(*) from public.circle_join_attempts a
    where a.user_id = v_user_id and a.attempted_at > now() - interval '1 hour'
  ) >= 10 then
    raise exception 'too_many_attempts';
  end if;

  select i.id, c.id, c.window_days into v_invite_id, v_challenge_id, v_window
  from public.challenge_invites i
  join public.challenges c on c.id = i.challenge_id
  where i.code = v_code and c.scope = 'personal' and c.archived_at is null
    and not public.is_blocked_pair(v_user_id, i.inviter_id);

  if v_invite_id is null then
    insert into public.circle_join_attempts (user_id) values (v_user_id);
    return null;
  end if;

  -- Já está no grupo: nada a fazer (devolve o desafio).
  if exists (
    select 1 from public.challenge_participants p
    where p.invite_id = v_invite_id and p.user_id = v_user_id
  ) then
    return v_challenge_id;
  end if;

  if (select count(*) from public.challenge_participants p where p.invite_id = v_invite_id) >= 8 then
    raise exception 'invite_full';
  end if;

  perform public.refresh_user_challenges(v_user_id);

  if not exists (
    select 1 from public.user_challenges
    where user_id = v_user_id and challenge_id = v_challenge_id and status = 'active'
  ) then
    if (select count(*) from public.user_challenges where user_id = v_user_id and status = 'active') >= 3 then
      raise exception 'too_many_active';
    end if;
    insert into public.user_challenges (user_id, challenge_id, ends_at)
    values (v_user_id, v_challenge_id, now() + make_interval(days => v_window));
  end if;

  insert into public.challenge_participants (invite_id, user_id) values (v_invite_id, v_user_id);
  return v_challenge_id;
end;
$$;

create or replace function public.challenge_group_state(p_challenge_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_metric text;
  v_target integer;
  v_person uuid;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if not public.kid_can(v_user_id, 'challenges') then return '[]'::jsonb; end if;

  select c.metric, c.target into v_metric, v_target
  from public.challenges c where c.id = p_challenge_id;
  if v_metric is null then return '[]'::jsonb; end if;

  -- Só quem faz parte de um grupo deste desafio enxerga as pessoas dele.
  if not exists (
    select 1
    from public.challenge_participants p
    join public.challenge_invites i on i.id = p.invite_id
    where i.challenge_id = p_challenge_id and p.user_id = v_user_id
  ) then
    return '[]'::jsonb;
  end if;

  for v_person in
    select distinct p.user_id
    from public.challenge_participants p
    join public.challenge_invites i on i.id = p.invite_id
    where i.challenge_id = p_challenge_id
      and i.id in (
        select p2.invite_id from public.challenge_participants p2 where p2.user_id = v_user_id
      )
  loop
    perform public.refresh_user_challenges(v_person);
  end loop;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'name', coalesce(nullif(btrim(pr.display_name), ''), '—'),
        'user_id', g.user_id,
        'is_me', g.user_id = v_user_id,
        'status', coalesce(r.status, 'none'),
        'progress', case
          when r.status = 'completed' then v_target
          when r.status in ('active', 'expired') then
            least(public.challenge_metric_value(v_metric, g.user_id, r.started_at, least(r.ends_at, now()) + interval '1 second'), v_target)
          else 0 end,
        'target', v_target
      )
      order by (g.user_id <> v_user_id), g.joined_at
    )
    from (
      select p.user_id, min(p.joined_at) as joined_at
      from public.challenge_participants p
      join public.challenge_invites i on i.id = p.invite_id
      where i.challenge_id = p_challenge_id
        and i.id in (
          select p2.invite_id from public.challenge_participants p2 where p2.user_id = v_user_id
        )
        and not public.is_blocked_pair(v_user_id, p.user_id)
      group by p.user_id
    ) g
    left join public.profiles pr on pr.id = g.user_id
    left join lateral (
      select uc.status, uc.started_at, uc.ends_at
      from public.user_challenges uc
      where uc.user_id = g.user_id and uc.challenge_id = p_challenge_id
      order by uc.started_at desc limit 1
    ) r on true
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
do $$
declare
  v_signature text;
begin
  foreach v_signature in array array[
    'public.kid_can(uuid, text)',
    'public.is_blocked_pair(uuid, uuid)',
    'public.is_circle_member(uuid, uuid)',
    'public.guard_kid_feature()',
    'public.filter_circle_event()',
    'public.guard_age_range()'
  ]
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', v_signature);
  end loop;

  foreach v_signature in array array[
    'public.my_parental_controls()',
    'public.create_parental_pin(text, date)',
    'public.update_parental_controls(text, boolean, boolean, boolean)',
    'public.block_user(uuid)',
    'public.unblock_user(uuid)',
    'public.my_blocked_users()',
    'public.circle_detail(uuid)',
    'public.list_prayer_requests(uuid)',
    'public.my_circle_events(integer)',
    'public.my_circles()',
    'public.challenge_invite_preview(text)',
    'public.accept_challenge_invite(text)',
    'public.challenge_group_state(uuid)'
  ]
  loop
    execute format('revoke execute on function %s from public, anon', v_signature);
    execute format('grant execute on function %s to authenticated', v_signature);
  end loop;
end;
$$;
