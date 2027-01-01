-- L08-047 e L07-119: security_alerts acumulava uma linha por amostra. Em
-- producao (27/12/2026): 4.773 db_bloat, 1.314 database_health e 252 smoke_test
-- abertos, sem nada que os fechasse.
--
--  * Alerta repetido (mesma categoria, severidade e assunto) atualiza o aberto
--    (`metadata.occurrences` / `last_seen_at`) em vez de inserir outro. Como o
--    INSERT e descartado, o Slack tambem nao recebe de novo.
--  * Alerta sem recorrencia ha 48h e resolvido (o bloat roda 1x por dia).
--    `database_health` tambem e fechado apos 24h por 20261228100800; se o
--    problema persistir, volta a abrir um por dia.
--  * As linhas repetidas que ja existem sao marcadas como resolvidas, nunca
--    apagadas. Desfazer: `is_resolved = false` onde
--    `metadata->>'auto_resolved_by' = 'dedupe_backfill'`.
--
-- So as tres categorias acima: os detectores de `performance.*` restantes releem
-- o alerta que acabaram de inserir.
--
-- INSERT de sessao de cliente (anon/authenticated) nao agrupa: o trigger BEFORE
-- roda antes do WITH CHECK da RLS, e descartar a linha depois de um UPDATE
-- SECURITY DEFINER deixaria qualquer logado reescrever alerta global ou de outro
-- workspace.

-- Volta: docs/db/voltas/20261228400500_alertas_sem_repeticao.sql
CREATE OR REPLACE FUNCTION internal.chave_de_alerta(p_severity text, p_message text, p_metadata jsonb)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  SELECT COALESCE(p_severity, '') || '|' || COALESCE(
    p_metadata->>'relname',
    regexp_replace(COALESCE(p_message, ''), '[0-9]+(\.[0-9]+)?', '#', 'g'))
$function$;

CREATE OR REPLACE FUNCTION internal.agrupa_alerta_repetido()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'internal', 'public', 'pg_catalog'
AS $function$
DECLARE
  v_id uuid;
BEGIN
  IF COALESCE(auth.role(), '') IN ('anon', 'authenticated')
     OR COALESCE(NEW.is_resolved, false)
     OR NEW.category IS NULL
     OR NEW.category NOT IN ('database_health', 'db_bloat', 'performance.smoke_test') THEN
    RETURN NEW;
  END IF;

  SELECT a.id INTO v_id
    FROM public.security_alerts AS a
   WHERE a.category = NEW.category
     AND a.is_resolved = false
     AND a.workspace_id IS NOT DISTINCT FROM NEW.workspace_id
     AND a.user_id IS NOT DISTINCT FROM NEW.user_id
     AND internal.chave_de_alerta(a.severity, a.message, a.metadata)
         = internal.chave_de_alerta(NEW.severity, NEW.message, NEW.metadata)
   ORDER BY a.created_at DESC
   LIMIT 1;

  IF v_id IS NULL THEN
    NEW.metadata := COALESCE(NEW.metadata, '{}'::jsonb)
      || jsonb_build_object('occurrences', 1, 'last_seen_at', now());
    RETURN NEW;
  END IF;

  UPDATE public.security_alerts AS a
     SET message = NEW.message,
         metadata = COALESCE(a.metadata, '{}'::jsonb) || COALESCE(NEW.metadata, '{}'::jsonb)
           || jsonb_build_object(
                -- metadata tambem e gravada por cliente: valor invalido nao derruba o INSERT.
                'occurrences', CASE WHEN pg_input_is_valid(a.metadata->>'occurrences', 'integer')
                                    THEN (a.metadata->>'occurrences')::int ELSE 1 END + 1,
                'last_seen_at', now()),
         updated_at = now()
   WHERE a.id = v_id;
  RETURN NULL;
END $function$;

CREATE INDEX IF NOT EXISTS idx_security_alerts_abertos_categoria
  ON public.security_alerts (category, created_at DESC) WHERE is_resolved = false;

-- Acumulado: fica aberto o mais recente de cada assunto, com a contagem.
WITH aberto AS (
  SELECT id,
         row_number() OVER w AS posicao,
         sum(COALESCE((metadata->>'occurrences')::int, 1))
           OVER (PARTITION BY category, workspace_id, internal.chave_de_alerta(severity, message, metadata)) AS total,
         count(*) OVER (PARTITION BY category, workspace_id, internal.chave_de_alerta(severity, message, metadata)) AS linhas
    FROM public.security_alerts
   WHERE is_resolved = false
     AND category IN ('database_health', 'db_bloat', 'performance.smoke_test')
  WINDOW w AS (PARTITION BY category, workspace_id, internal.chave_de_alerta(severity, message, metadata)
               ORDER BY created_at DESC, id)
)
UPDATE public.security_alerts AS a
   SET is_resolved = (aberto.posicao > 1),
       resolved_at = CASE WHEN aberto.posicao > 1 THEN now() ELSE a.resolved_at END,
       metadata = COALESCE(a.metadata, '{}'::jsonb) || CASE
         WHEN aberto.posicao > 1 THEN jsonb_build_object('auto_resolved_by', 'dedupe_backfill')
         ELSE jsonb_build_object('occurrences', aberto.total, 'last_seen_at', a.created_at)
       END
  FROM aberto
 WHERE a.id = aberto.id
   AND aberto.linhas > 1;

DROP TRIGGER IF EXISTS trg_agrupa_alerta_repetido ON public.security_alerts;
CREATE TRIGGER trg_agrupa_alerta_repetido
  BEFORE INSERT ON public.security_alerts
  FOR EACH ROW EXECUTE FUNCTION internal.agrupa_alerta_repetido();

CREATE OR REPLACE FUNCTION internal.resolve_alertas_parados()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'internal', 'public', 'pg_catalog'
AS $function$
DECLARE
  v_total integer;
BEGIN
  UPDATE public.security_alerts
     SET is_resolved = true,
         resolved_at = now(),
         metadata = COALESCE(metadata, '{}'::jsonb)
           || jsonb_build_object('auto_resolved_by', 'sem_recorrencia_48h')
   WHERE is_resolved = false
     AND category IN ('database_health', 'db_bloat', 'performance.smoke_test')
     AND COALESCE(CASE WHEN pg_input_is_valid(metadata->>'last_seen_at', 'timestamptz')
                       THEN (metadata->>'last_seen_at')::timestamptz END,
                  created_at) < now() - interval '48 hours';
  GET DIAGNOSTICS v_total = ROW_COUNT;
  RETURN v_total;
END $function$;

REVOKE ALL ON FUNCTION internal.resolve_alertas_parados() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('resolve-alertas-parados', '23 * * * *', 'SELECT internal.resolve_alertas_parados()');
  END IF;
END $$;
