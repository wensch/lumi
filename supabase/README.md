# Supabase — Lumi

Schema inicial do banco (auth, tabelas, RLS). Ver
[docs/lumi-briefing.md §15](../docs/lumi-briefing.md) para o racional de
produto por trás de cada tabela.

## Migrations

| Arquivo                                   | Conteúdo                                                                                                                                                                   |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `migrations/00001_initial_schema.sql`     | Tabelas: profiles, streaks, bible_sources, content, devotional_sessions, xp_events, achievements, user_achievements, prayer_entries, lumi_state, notification_preferences. |
| `migrations/00002_row_level_security.sql` | RLS: cada usuário só acessa seus próprios dados; catálogo editorial (content, bible_sources, achievements) é leitura pública.                                              |
| `migrations/00003_new_user_bootstrap.sql` | Trigger que cria profile/streak/lumi_state/notification_preferences automaticamente no signup.                                                                             |

## Como aplicar

### Opção A — projeto novo via Supabase CLI

```bash
npx supabase login
npx supabase link --project-ref <seu-project-ref>
npx supabase db push
```

### Opção B — colar direto no SQL Editor

No painel do projeto (SQL Editor), rode os 3 arquivos de `migrations/` **em
ordem numérica**, um de cada vez.

## Depois de aplicar

1. Copie `../.env.example` para `../.env` e preencha com a URL e a anon key
   do projeto (Project Settings > API).
2. Em **Authentication > Providers**, confirme que Email está habilitado.
   Magic link usa o mesmo provider de Email (Supabase envia link em vez de
   pedir senha, dependendo do método de chamada no client). Para Google/Apple
   OAuth, configure client IDs em **Authentication > Providers** — vai exigir
   configuração adicional nativa (bundle id / package name) antes de
   funcionar em build real, não só no client.

## Segurança e privacidade (briefing §15.6)

- `prayer_entries` tem RLS estrita: só o dono lê/escreve suas orações.
  Nenhuma policy dá acesso a outro usuário nem a `anon`.
- `xp_events` é append-only: authenticated pode inserir, não pode
  editar/apagar eventos já criados.
- Nenhuma tabela pessoal tem policy para o role `anon` — leitura pública só
  existe em `content` (publicados), `bible_sources` (aprovados) e
  `achievements` (catálogo).
- Deletar o usuário em `auth.users` cascateia para todas as tabelas
  pessoais (profiles, streaks, devotional_sessions, xp_events,
  prayer_entries, lumi_state, notification_preferences, user_achievements) —
  cobre o requisito de "permitir exclusão dos registros do usuário".

### Avisos esperados no Security Advisor

`complete_devotional_session` e `complete_onboarding` disparam o aviso
**"Signed-In Users Can Execute SECURITY DEFINER Function"** (lint 0029).
Isso é esperado, não um bug: ambas as funções precisam de `SECURITY
DEFINER` para escrever em `streaks`/`xp_events`/`notification_preferences`
(que o usuário não pode alterar via RLS direto), mas validam `auth.uid()`
internamente e só escrevem na linha do próprio usuário chamador — o padrão
"endpoint público intencional" que a
[própria documentação do lint](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)
descreve como seguro. Revogar `EXECUTE` quebraria onboarding e devocional.

Mitigação aplicada (`migrations/00011_security_definer_hardening.sql`):
validação explícita de entrada (faixa etária, nome, tamanho de reflexão)
para que dados inválidos gerem erro claro da própria função em vez de
estourar um constraint genérico do banco. O aviso do Security Advisor
continua aparecendo mesmo assim — isso é esperado, já que o lint sinaliza
a existência do `SECURITY DEFINER` em si, não uma vulnerabilidade
detectada. Reconhecer/ignorar o aviso no dashboard (Security Advisor →
clicar no finding) é a ação correta depois de revisar; não há mudança de
código que faça o aviso desaparecer sem revogar o acesso.

## Migrations 00004 a 00039

Aplique **todas** as migrations em ordem numérica (a tabela acima lista só as três primeiras).
A `00013_security_and_streak_hardening.sql` fecha a escrita direta do cliente em XP/sequência/
conquistas, passa a validar e gravar o fuso do usuário (`set_user_timezone`) e deixa
`complete_devotional_session` idempotente. É segura de aplicar com o app antigo no ar.
A `00014_ai_quota_and_reflection_clear.sql` cria o limite diário de perguntas à IA (15 por dia,
função `consume_ai_quota`; a edge function `ask-about-devotional` está desligada desde 30/12/2026) e a função
`clear_session_reflection`, usada pelo botão de apagar reflexão no histórico. Depois de aplicá-la,
reimplante a edge function para o limite passar a valer (sem a função no banco, a edge function
segue sem limite em vez de quebrar).

A `00015_circles.sql` cria os círculos (Fase 3, social): tabelas fechadas para o cliente e funções
que conferem a participação. Sem ela a aba Círculos mostra "estão sendo preparados".

A `00016_streak_freeze.sql` cria a **Folga** (proteção de sequência): colunas `freezes` e
`last_freeze_date` em `streaks` e uma nova `complete_devotional_session` com os campos
`freeze_used`, `freeze_earned` e `freezes_left`. O conector do Supabase cancela SQL com `DROP` ou
`DELETE`; nesse caso rode `supabase/patches/00016_streak_freeze_function.sql` pelo SQL Editor.
Seguro com o app antigo no ar (os campos novos são só extras no retorno).

A `00017_more_achievements.sql` amplia o catálogo de 3 para 14 conquistas (sequências de 3 a 100 dias,
10/50/100 momentos, primeira reflexão, recomeço, primeiro círculo e primeira torcida) e recria
`complete_devotional_session` avaliando todas ao concluir o momento. Não usa `DROP` nem `DELETE`,
então o conector do Supabase aplica sozinho.

A `00018_circle_events_and_push.sql` cria os avisos dos círculos (`circle_events`), os tokens de push
(`device_tokens`), as colunas `return_enabled`, `circles_enabled` e `language` em
`notification_preferences`, e faz torcer/orar/gratidão/novo pedido gerarem avisos. Depois de
aplicá-la, publique a edge function `supabase/functions/notify-circle-events` e siga
`docs/push-setup.md` (Firebase + os segredos `FCM_SERVICE_ACCOUNT` no Supabase e
`GOOGLE_SERVICES_JSON_BASE64` no GitHub). Sem os segredos o push não sai, mas os avisos aparecem
dentro do app.

A `00019_reading_plans.sql` cria os planos de leitura (`reading_plans`, `reading_plan_days`,
`user_reading_plans`), as funções para listar, começar, pausar e consultar o plano ativo, a conquista
"Plano concluído" e recria `complete_devotional_session` (agora avança o plano e avalia as conquistas a
cada conclusão). Depois dela, rode `supabase/seed-reading-plans.sql` (6 planos montados só com
devocionais já aprovados). Sem `DROP` nem `DELETE`: o conector do Supabase aplica sozinho.

A `00020_challenges.sql` cria os desafios (`challenges`, `user_challenges`, `circle_challenges`), as
funções `list_challenges`, `start_challenge`, `abandon_challenge`, `circle_challenge_state`,
`start_circle_challenge` e `stop_circle_challenge`, as conquistas "Desafio cumprido" e "Juntos até o
fim" e recria `complete_devotional_session` (atualiza o progresso dos desafios a cada conclusão).
Depois dela, rode `supabase/seed-challenges.sql` (6 desafios pessoais e 3 de círculo). Sem `DROP` nem
`DELETE`.

A `00021_policy_initplan_and_fk_indexes.sql` e a `00022_pente_fino_hardening.sql` vêm do pente fino de
11/10/2026. A 00021 só melhora desempenho (RLS com `(select auth.uid())` e índices de chaves
estrangeiras). A 00022 fecha falhas: o cliente deixa de inserir/apagar `profiles` (um fuso inválido
derrubava os círculos dos outros), tira privilégios sobrantes, faz o prazo dos desafios valer, limita
quem para o desafio do círculo, endurece `complete_devotional_session` (uma falha nos desafios não
bloqueia o momento do dia; "momentos" contam dias distintos) e limita 10 sessões abertas por dia.
A `00023_circle_bans.sql` faz a pessoa removida pelo criador não voltar com o mesmo código de convite
(`circle_bans`; sair sozinho não veta). A função de remover ficou como `remove_circle_member_core`
(fechada ao cliente), chamada pela pública.
A `00024_seasonal_events.sql` cria os eventos do calendário cristão (Advento, Natal, Páscoa): tabela
`seasonal_events` (datas por ano), `reading_plans.event_slug`, `content.seasonal` (fora do sorteio do
dia), `active_events()` e as conquistas de evento. Depois dela, rode `supabase/seed-events.sql` (39
devocionais, 3 planos e as datas de 2026 a 2035; revisão em `docs/devocionais-eventos.md`). Para
testar fora da época, as janelas de 2026 podem ser abertas à mão; `patches/restore-event-windows.sql`
volta às datas reais.
A `00025_custom_challenges.sql` deixa a pessoa criar o próprio desafio (pessoal ou do círculo):
`challenges.owner_id/circle_id/created_by/archived_at`, `create_custom_challenge` (valida nome, meta e
prazo, limita 10 por dia e já começa) e `archive_custom_challenge`; as listas passam a mostrar os
desafios próprios junto dos exemplos. A `00026_custom_plans.sql` faz o mesmo com planos de leitura:
`create_custom_plan` (cada dia vira uma linha privada em `content` com `owner_id`, lida só pelo dono;
link só da YouVersion), `archive_custom_plan`, e as funções de planos passam a esconder os planos dos
outros e os arquivados. A API pública da YouVersion não traz o conteúdo dos planos deles; por isso o
"plano do YouVersion" só acompanha os dias dentro do Lumi.
A `00027_pente_fino_planos_desafios.sql` (pente fino de 16/10) endurece os desafios e planos próprios
(títulos invisíveis, tetos, toques simultâneos, desafio arquivado), corrige `reading_plan_detail` para
planos de evento de edições passadas e faz sair/remover do círculo registrar antes o desafio que já bateu
a meta (`leave_circle` virou uma função fina que chama `leave_circle_core`).
A `00028_metrics_and_error_reports.sql` cria as métricas de uso (`app_events`, `track_event`, `metrics_summary`,
só no SQL Editor) e o relatório de erros anônimo (`app_errors`, `report_app_error`). Guia em `docs/metricas.md`.
A `00029_content_translations.sql` guarda as traduções para inglês do conteúdo (`content_translations`,
`reading_plan_translations`, `challenge_translations`; leitura pública só do que está publicado). Depois dela,
rode `supabase/seed-translations-en.sql` (73 devocionais, 9 planos e 9 desafios). A tradução foi feita pelo
Claude e precisa de revisão antes da publicação.
A `00030_challenge_rewards.sql` cria `my_challenge_rewards()` (quais desafios a pessoa já concluiu: o slug dos exemplos e
'custom'); o app usa isso para liberar os itens do Lumi que cada desafio dá (src/features/lumi/outfits.ts).
A `00031_challenge_invites.sql` deixa convidar alguém para o mesmo desafio pessoal: `challenge_invites` e
`challenge_participants` (sem acesso direto), `create_challenge_invite`, `challenge_invite_preview`,
`accept_challenge_invite` (até 8 pessoas por convite, mesmo limite de 3 desafios ativos) e `challenge_group_state`
(nome e andamento de cada pessoa do grupo, nada mais). `list_challenges` passou a trazer também o desafio de outra
pessoa que a gente aceitou e quantas pessoas fazem junto. O link do convite é a página `site/desafio`.
A `00032_text_guards.sql` limita o nome de exibição a 100 caracteres (também por PATCH em `profiles`) e barra, por
gatilho (`guard_visible_text`), caracteres invisíveis e de direção em títulos de desafio/plano, nome de círculo,
nome de exibição e título de dia de plano próprio (achados do loop de agentes). Teste: `supabase/tests/t32.sql`.
A `00033_translation_policies_fix.sql` conserta a leitura das traduções de plano e de desafio: as políticas consultavam
`reading_plans`/`challenges`, que anon/authenticated não podem ler, e a leitura toda falhava (o app em inglês ficava com
planos e desafios em português). Agora usam as funções `is_published_plan` e `is_published_challenge`. Teste: `t33.sql`.
A `00034`/`00035` ajustam o gatilho de texto (emoji composto com U+200D passa; texto vazio não é barrado).
A `00036_account_deletion_guards.sql` prepara a exclusão de conta: um gatilho BEFORE DELETE em `auth.users` passa o círculo
ao membro mais antigo, passa o desafio próprio a quem começou primeiro e guarda as denúncias sem identificar a pessoa
(`circle_reports.reporter_id` vira anulável). A `00037_purge_old_data.sql` cria `purge_old_data()` (limpeza dos prazos da
política de privacidade, agendada por pg_cron todo dia às 03:17 UTC). A `00038_scrub_error_text_more.sql` limpa também
aspas curvas, crases e tokens nos relatórios de erro. Teste: `t34.sql`.
A `00039_parental_consent.sql` guarda o consentimento dos pais para a faixa 'Criança' (`parental_consents`,
`record_parental_consent`) e faz `complete_onboarding` recusar 'kid' sem ele. Teste: `t35.sql`.
A `00040_child_safety_and_blocks.sql` cria o controle dos pais (`parental_controls`, PIN com hash, três chaves desligadas por
padrão para 'kid', valendo por gatilho e por `is_circle_member`), impede a criança de trocar a própria faixa etária e cria o
bloqueio de pessoas (`user_blocks`, `block_user`, `unblock_user`, `my_blocked_users`). Teste: `t36.sql`.
A `00041_report_moderation.sql` dá dono às denúncias: a tabela `moderators` (preenchida só pelo SQL Editor) diz quem recebe o
push e vê Configurações > Denúncias (`my_moderation`, `open_reports`, `resolve_report`); repetir a mesma denúncia não cria outra
linha e há teto de 20 por dia. Publique a `notify-circle-events` depois dela. Teste: `t41.sql`.
A função de servidor `delete-account` (supabase/functions/delete-account) exclui a conta de quem chama; só a publique depois
da 00036. O botão está em Configurações > Conta (src/features/account).
Os cenários de teste (Postgres 16 local, sem tocar o projeto real) estão em `supabase/tests/`.
