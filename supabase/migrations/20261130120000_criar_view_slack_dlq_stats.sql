-- A view public.slack_dlq_stats é lida por src/components/slack/SlackDlqPanel.tsx:34
-- e declarada em src/integrations/supabase/types.ts, mas nunca chegou a produção:
-- a criação anterior está dentro de um bloco com EXCEPTION que a engoliu em silêncio.
-- Idempotente: CREATE OR REPLACE + grant reaplicável.
CREATE OR REPLACE VIEW public.slack_dlq_stats
WITH (security_invoker = true) AS
SELECT
  workspace_id,
  COUNT(*) FILTER (WHERE resolved_at IS NULL AND attempts < 5) AS pending,
  COUNT(*) FILTER (WHERE resolved_at IS NULL AND attempts >= 5) AS dead,
  COUNT(*) FILTER (WHERE resolved_at IS NOT NULL) AS resolved,
  MAX(created_at) FILTER (WHERE resolved_at IS NULL) AS oldest_pending_at,
  MAX(attempts) FILTER (WHERE resolved_at IS NULL) AS max_attempts
FROM public.slack_dispatch_dlq
GROUP BY workspace_id;

GRANT SELECT ON public.slack_dlq_stats TO authenticated;
GRANT ALL ON public.slack_dlq_stats TO service_role;

COMMENT ON VIEW public.slack_dlq_stats IS
  'Resumo por workspace da fila de despacho Slack (pendentes, mortas apos 5 tentativas, resolvidas). Consumida por SlackDlqPanel.';
