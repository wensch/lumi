\set ON_ERROR_STOP off
\pset format unaligned
\pset tuples_only on
\set A '''aaaa0000-0000-0000-0000-000000000001'''
\set B '''bbbb0000-0000-0000-0000-000000000002'''
\set M '''eeee0000-0000-0000-0000-000000000005'''
insert into auth.users (id) values (:A),(:B),(:M) on conflict do nothing;
insert into public.profiles (id, timezone, display_name) values (:A,'America/Sao_Paulo','Ana'),(:B,'America/Sao_Paulo','Bia'),(:M,'America/Sao_Paulo','Moderadora')
  on conflict (id) do update set display_name = excluded.display_name;
truncate public.circles, public.circle_reports, public.moderators, public.user_blocks, public.circle_join_attempts cascade;
insert into public.moderators values (:M);
set role authenticated;
select set_config('request.jwt.claim.sub',:A,false);
select r->>'id' as c, r->>'invite_code' as code from (select public.create_circle('Círculo') r) s \gset
select public.create_prayer_request(:'c'::uuid, 'Texto ruim') as p \gset
select set_config('request.jwt.claim.sub',:B,false);
select public.join_circle(:'code');
\echo '== Bia denuncia o pedido 2x e a pessoa 1x (esperado depois: 2 linhas)'
select public.report_circle_content(:'c'::uuid, :'p'::uuid, :A, 'inappropriate');
select public.report_circle_content(:'c'::uuid, :'p'::uuid, :A, 'inappropriate');
select public.report_circle_content(:'c'::uuid, null, :A, 'inappropriate');
\echo '== quem não modera (esperado: is_moderator false; forbidden x2; permission denied x2)'
select public.my_moderation();
select public.open_reports();
select public.resolve_report(gen_random_uuid(), true);
select * from public.moderators;
select public.is_moderator(:B);
\echo '== quem está fora do círculo não denuncia (esperado: not_member)'
select set_config('request.jwt.claim.sub',:M,false);
select public.report_circle_content(:'c'::uuid, null, :A, 'x');
\echo '== moderadora (esperado: true e 2; lista com Ana, texto do pedido, sem quem denunciou)'
select public.my_moderation();
select jsonb_pretty(public.open_reports());
\echo '== marcar a pessoa como vista e apagar o pedido (esperado: 0 abertas, 0 pedidos, 2 denúncias guardadas)'
select x->>'id' as rp from jsonb_array_elements(public.open_reports()) x where x->>'kind' = 'person' \gset
select x->>'id' as rq from jsonb_array_elements(public.open_reports()) x where x->>'kind' = 'request' \gset
select public.resolve_report(:'rp'::uuid, false);
select public.resolve_report(:'rq'::uuid, true);
select public.my_moderation();
\echo '== id inexistente (esperado: not_found)'
select public.resolve_report(gen_random_uuid(), false);
reset role;
select (select count(*) from public.prayer_requests), (select count(*) from public.circle_reports);
\echo '== teto de 20 por dia (esperado: rate_limited)'
insert into public.circle_reports (reporter_id, circle_id, reason) select :B, :'c'::uuid, 'x' from generate_series(1,20);
set role authenticated;
select set_config('request.jwt.claim.sub',:B,false);
select public.report_circle_content(:'c'::uuid, null, :A, 'y');
\echo '== sem login (esperado: permission denied)'
set role anon;
select public.open_reports();
