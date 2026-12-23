-- public.ia_credito_saldo: view agregada passa a respeitar a RLS de quem consulta.
--
-- Medido em producao (qdlnzopxrlsoljcrcmzv) em 23/12/2026: das 26 views de
-- `public`, ia_credito_saldo e a unica sem `security_invoker`
--
--   select c.relname, c.reloptions from pg_class c
--     join pg_namespace n on n.oid = c.relnamespace
--    where n.nspname = 'public' and c.relkind = 'v'
--      and (c.reloptions is null
--           or not (c.reloptions::text like '%security_invoker%'));
--   -> ia_credito_saldo | NULL
--
-- A view e dona de `postgres` e agrega ia_credito_lancamento, que tem RLS por
-- colaborador (ia_credito_lancamento_self casa dp_colaborador_id com o
-- auth.uid() em ia_credito_colaborador; ia_credito_lancamento_admin libera o
-- admin do workspace). Sem security_invoker a view roda como o dono e ignora
-- essa RLS, e `authenticated` tem SELECT na view -- ou seja, qualquer sessao
-- logada ve o saldo de tokens de todo mundo.
--
-- Reverter: ALTER VIEW public.ia_credito_saldo SET (security_invoker = false);

BEGIN;

ALTER VIEW public.ia_credito_saldo SET (security_invoker = true);

COMMIT;
