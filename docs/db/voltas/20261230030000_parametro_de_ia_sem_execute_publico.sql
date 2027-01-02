-- VOLTA da 20261230030000_parametro_de_ia_sem_execute_publico.sql. Nao e migration: rodar a mao, com o dono.
-- Rode com: psql -v ON_ERROR_STOP=1 --single-transaction -f este_arquivo.sql
--
-- Nao ha o que desfazer sem regressao: a entrega so TIRA permissao de anonimo e PUBLIC.
-- A volta restaura apenas o que a aplicacao precisa (authenticated e service_role) e
-- recusa, para de verdade, se a funcao tiver ficado sem EXECUTE para alguem legítimo.

BEGIN;

DO $$
DECLARE faltando text;
BEGIN
  SELECT string_agg(p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')', ', ')
    INTO faltando
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname IN ('ia_parametro_vigente', 'ia_parametro_cargos')
     AND (NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
          OR NOT has_function_privilege('service_role', p.oid, 'EXECUTE'));
  IF faltando IS NOT NULL THEN
    RAISE EXCEPTION 'volta recusada: a funcao % ficou sem EXECUTE para authenticated/service_role; restaure o grant antes', faltando;
  END IF;
END $$;

COMMIT;
