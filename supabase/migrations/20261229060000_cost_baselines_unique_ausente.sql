-- compute_cost_baselines morria em 42P10: a UNIQUE nunca existiu no banco real.
--
-- 20260418011629 declara a tabela com
--   UNIQUE (workspace_id, scope, scope_id, hour_of_day, day_of_week)
-- mas em producao cost_baselines ja existia (CREATE TABLE IF NOT EXISTS virou no-op),
-- e 20261126234500 consolida as colunas por ALTER sem recriar a constraint.
-- Resultado medido: pg_constraint em public.cost_baselines so tem pkey + 3 CHECKs.
--
-- A funcao faz dois ON CONFLICT exatamente nessa tupla, entao TODA chamada -- o botao
-- da tela de custos e o cron -- falhava com
--   there is no unique or exclusion constraint matching the ON CONFLICT specification
-- e nenhuma baseline era gravada. Sem baseline, detect_cost_anomalies nunca passa do
-- filtro sample_count >= 3 e nunca gera alerta: a tela de custo fica vazia.
--
-- Detalhe que impede o indice ingenuo: com scope='workspace' o scope_id fica NULL, e
-- UNIQUE padrao trata NULL como distinto (cada linha nova seria "unica"), que e o mesmo
-- que nao ter constraint. Por isso NULLS NOT DISTINCT (PG15+); em versao anterior o
-- indice e criado com COALESCE sobre scope_id, que tem o mesmo efeito.
--
-- Idempotente: nao faz nada se o indice equivalente ja existir.

-- Volta: docs/db/voltas/20261229060000_cost_baselines_unique_ausente.sql
DO $do$
DECLARE
  _nome constant text := 'cost_baselines_scope_hora_dow_unique';
  _pg_ver integer := current_setting('server_version_num')::integer;
BEGIN
  IF to_regclass('public.cost_baselines') IS NULL THEN
    RAISE NOTICE 'public.cost_baselines ainda nao existe; a UNIQUE nasce no CREATE TABLE';
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_class c
     WHERE c.relname = _nome
       AND c.relnamespace = 'public'::regnamespace
  ) THEN
    RAISE NOTICE 'indice % ja existe (no-op)', _nome;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_constraint con
     WHERE con.conrelid = 'public.cost_baselines'::regclass
       AND con.contype IN ('u','p')
       AND con.conkey @> (
         SELECT array_agg(a.attnum ORDER BY a.attnum)
           FROM pg_attribute a
          WHERE a.attrelid = 'public.cost_baselines'::regclass
            AND a.attname IN ('workspace_id','scope','scope_id','hour_of_day','day_of_week')
       )
  ) THEN
    RAISE NOTICE 'cost_baselines ja tem UNIQUE compativel (no-op)';
    RETURN;
  END IF;

  -- CONCURRENTLY nao roda dentro de bloco DO; a tabela e pequena (0 linhas em producao
  -- na medicao de 29/12/2026), entao o CREATE INDEX direto e o caminho seguro aqui.
  IF _pg_ver >= 150000 THEN
    EXECUTE format(
      'CREATE UNIQUE INDEX %I ON public.cost_baselines '
      '(workspace_id, scope, scope_id, hour_of_day, day_of_week) NULLS NOT DISTINCT',
      _nome);
  ELSE
    EXECUTE format(
      'CREATE UNIQUE INDEX %I ON public.cost_baselines '
      '(workspace_id, scope, coalesce(scope_id, ''''), hour_of_day, day_of_week)',
      _nome);
  END IF;

  RAISE NOTICE 'indice unico % criado; compute_cost_baselines volta a gravar', _nome;
END
$do$;
