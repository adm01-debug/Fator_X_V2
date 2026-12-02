-- Etapas 009, 015 e 019 do docs/qa/04-PLANO.md — lado do banco do portao de
-- identidade das edges de job (`supabase/functions/_shared/callerIdentity.ts`).
--
-- As tres functions passam a aceitar o cabecalho `x-cron-secret` conferido por
-- `public.verify_cron_token(_name, _token)`, mecanismo que o repositorio ja tem
-- (`internal.cron_tokens`, usado por crm-cadence-runner). Sem a linha com o nome do
-- job, a RPC devolve false e o caminho do job fica fechado -- o que e seguro, mas
-- faria um job futuro falhar em silencio. Entao o token nasce aqui, gerado pelo
-- banco, para o dia em que o job for criado.
--
-- MEDIDO em 02/12/2026 (cron.job): nenhum dos 26 jobs ativos chama estas tres
-- functions hoje. Estas linhas nao mudam comportamento nenhum agora; elas evitam
-- que a criacao do job venha acompanhada de um 401 silencioso.
--
-- Token por job de proposito: um token vazado de um job nao serve para disparar
-- outro. Rotacao: SELECT internal.rotate_cron_token('<nome>').

INSERT INTO internal.cron_tokens (name, token)
VALUES
  ('queue-worker', encode(gen_random_bytes(32), 'hex')),
  ('synthetic-runner', encode(gen_random_bytes(32), 'hex')),
  ('slack-rag-sync', encode(gen_random_bytes(32), 'hex'))
ON CONFLICT (name) DO NOTHING;
