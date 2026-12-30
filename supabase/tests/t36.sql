\set ON_ERROR_STOP off
\pset format unaligned
\pset tuples_only on
\set A '''aaaa0000-0000-0000-0000-000000000001'''
\set B '''bbbb0000-0000-0000-0000-000000000002'''
\set K '''dddd0000-0000-0000-0000-000000000004'''
insert into auth.users (id) values (:A),(:B),(:K) on conflict do nothing;
insert into public.profiles (id, timezone, display_name) values (:A, 'America/Sao_Paulo', 'Ana'), (:B, 'America/Sao_Paulo', 'Bia'), (:K, 'America/Sao_Paulo', 'Kiko')
  on conflict (id) do update set display_name = excluded.display_name, age_range = null;
insert into public.notification_preferences (user_id) values (:A),(:B),(:K) on conflict do nothing;
insert into public.streaks (user_id) values (:A),(:B),(:K) on conflict do nothing;
truncate public.circles, public.challenge_invites, public.user_blocks, public.parental_controls, public.parental_consents, public.circle_join_attempts, public.user_challenges cascade;
\ir ../seed-challenges.sql

set role authenticated;

\echo '== Ana cria círculo; Kiko (criança) conclui o cadastro com consentimento'
select set_config('request.jwt.claim.sub',:A,false);
select (public.create_circle('Família'))->>'invite_code' as code \gset
select set_config('request.jwt.claim.sub',:K,false);
\echo '== PIN sem consentimento (esperado: parental_consent_required)'
select public.create_parental_pin('123456', '1980-01-01');
\echo '== virar criança por PATCH sem consentimento (esperado: parental_consent_required)'
update public.profiles set age_range = 'kid' where id = :K;
select public.record_parental_consent('Maria Souza', 'mae@exemplo.com', '2026-12');
select public.complete_onboarding('Kiko', 'kid', '08:00');

\echo '== tudo desligado por padrão (esperado: is_kid t, has_pin f, tudo false)'
select public.my_parental_controls();
\echo '== entrar, criar círculo, convidar para desafio, ver convite (esperado: parental_control x4)'
select public.join_circle(:'code');
select public.create_circle('Do Kiko');
select public.create_custom_challenge('personal', null, 'Orar juntos', 'Orar', null, 'prayers', 3, 7) as kc \gset
select public.create_challenge_invite(:'kc'::uuid);
select public.challenge_invite_preview('ZZZZZZZZ');
\echo '== trocar a faixa etária: PATCH e onboarding (esperado: parental_control x2)'
update public.profiles set age_range = 'adult' where id = :K;
select public.complete_onboarding('Kiko', 'adult', '08:00');

\echo '== ligar sem PIN criado (esperado: no_pin); PIN curto (invalid_input); menor de idade (not_allowed)'
select public.update_parental_controls('123456', true, true, true)->>'error';
select public.create_parental_pin('1234', '1980-01-01');
select public.create_parental_pin('123456', (current_date - interval '17 years')::date)->>'error';
\echo '== adulto cria o PIN (true) e não dá para criar outro (pin_exists)'
select public.create_parental_pin('123456', '1980-01-01')->>'ok';
select public.create_parental_pin('999999', '1980-01-01')->>'error';
\echo '== PIN errado 5x e depois o certo (esperado: wrong_pin x5, locked)'
select public.update_parental_controls('000000', true, true, true)->>'error';
select public.update_parental_controls('000000', true, true, true)->>'error';
select public.update_parental_controls('000000', true, true, true)->>'error';
select public.update_parental_controls('000000', true, true, true)->>'error';
select public.update_parental_controls(null, true, true, true)->>'error';
select public.update_parental_controls('123456', true, true, true)->>'error';
reset role; update public.parental_controls set locked_until = null; set role authenticated;

\echo '== só círculos: entra e lê, mas não escreve (esperado: true / t / 2 pessoas / parental_control / parental_control)'
select public.update_parental_controls('123456', true, false, false)->>'ok';
select public.join_circle(:'code') as cid \gset
select :'cid' <> '';
select jsonb_array_length(public.circle_detail(:'cid'::uuid)->'members');
select public.create_prayer_request(:'cid'::uuid, 'Pela prova');
select public.create_custom_challenge('circle', :'cid'::uuid, 'Orar juntos', 'Orar', null, 'prayers', 3, 7);
\echo '== com escrita ligada (esperado: true / t); desafio com amigos (t)'
select public.update_parental_controls('123456', true, true, true)->>'ok';
select public.create_prayer_request(:'cid'::uuid, 'Pela prova') is not null;
select length(public.create_challenge_invite(:'kc'::uuid)) = 8;
\echo '== responsável desliga: some tudo (esperado: true / 0 / not_member / not_member)'
select public.update_parental_controls('123456', false, true, false)->>'ok';
select jsonb_array_length(public.my_circles());
select public.circle_detail(:'cid'::uuid);
select public.list_prayer_requests(:'cid'::uuid);
\echo '== desligado também não recebe aviso de pedido novo (esperado: 0)'
select set_config('request.jwt.claim.sub',:A,false);
select public.create_prayer_request(:'cid'::uuid, 'Pela viagem') is not null;
reset role; select count(*) from public.circle_events where recipient_id = :K; set role authenticated;

\echo '== Bia entra e publica; Ana vê 3 pedidos e 1 aviso de Bia'
select set_config('request.jwt.claim.sub',:B,false);
select public.join_circle(:'code') is not null;
select public.create_prayer_request(:'cid'::uuid, 'Pedido da Bia') as br \gset
select set_config('request.jwt.claim.sub',:A,false);
select jsonb_array_length(public.list_prayer_requests(:'cid'::uuid));
select count(*) from jsonb_array_elements(public.my_circle_events()->'items') e where e->>'actor_name' = 'Bia';
\echo '== bloquear a si mesma / desconhecido (esperado: forbidden / not_found)'
select public.block_user(:A);
select public.block_user('eeee0000-0000-0000-0000-000000000009');
\echo '== Ana bloqueia Bia 2x (sem erro): some pedido e aviso (esperado: 2 / 0 / Bia / true)'
select public.block_user(:B); select public.block_user(:B);
select jsonb_array_length(public.list_prayer_requests(:'cid'::uuid));
select count(*) from jsonb_array_elements(public.my_circle_events()->'items') e where e->>'actor_name' = 'Bia';
select public.my_blocked_users()->0->>'name';
select m->>'blocked_by_me' from jsonb_array_elements(public.circle_detail(:'cid'::uuid)->'members') m where m->>'name' = 'Bia';
\echo '== Bia não percebe: torce sem erro, Ana não recebe; Bia não vê os pedidos de Ana (esperado: 2 / false / 0)'
select set_config('request.jwt.claim.sub',:B,false);
select public.cheer_circle_member(:'cid'::uuid, :A);
select jsonb_array_length(public.list_prayer_requests(:'cid'::uuid));
select m->>'blocked_by_me' from jsonb_array_elements(public.circle_detail(:'cid'::uuid)->'members') m where m->>'name' = 'Ana';
select jsonb_array_length(public.my_blocked_users());
\echo '== convite de desafio de quem bloqueou: código não vale (esperado: t / t)'
select set_config('request.jwt.claim.sub',:A,false);
select public.create_custom_challenge('personal', null, 'Desafio da Ana', 'Orar', null, 'prayers', 3, 7) as ac \gset
select public.create_challenge_invite(:'ac'::uuid) as acode \gset
select set_config('request.jwt.claim.sub',:B,false);
select public.challenge_invite_preview(:'acode') is null, public.accept_challenge_invite(:'acode') is null;
\echo '== desbloquear: volta tudo (esperado: 3 / 1 / 0)'
select set_config('request.jwt.claim.sub',:A,false);
select public.unblock_user(:B);
select jsonb_array_length(public.list_prayer_requests(:'cid'::uuid));
select count(*) from jsonb_array_elements(public.my_circle_events()->'items') e where e->>'actor_name' = 'Bia';
select jsonb_array_length(public.my_blocked_users());
\echo '== grupo do desafio: Bia aceita e aparece com user_id; bloqueada, some (esperado: 2 / 1)'
select set_config('request.jwt.claim.sub',:B,false);
select public.accept_challenge_invite(:'acode') is not null;
select set_config('request.jwt.claim.sub',:A,false);
select count(x->>'user_id') from jsonb_array_elements(public.challenge_group_state(:'ac'::uuid)) x;
select public.block_user(:B);
select count(x->>'user_id') from jsonb_array_elements(public.challenge_group_state(:'ac'::uuid)) x;
\echo '== tabelas e auxiliares fechadas (esperado: permission denied x4)'
select count(*) from public.parental_controls;
select count(*) from public.user_blocks;
select public.kid_can(:K, 'circles');
select public.is_blocked_pair(:A, :B);
\echo '== o hash não é o PIN (esperado: t)'
reset role; select pin_hash like '$2a$%' from public.parental_controls where user_id = :K;
set role anon; select public.my_blocked_users(); reset role;
