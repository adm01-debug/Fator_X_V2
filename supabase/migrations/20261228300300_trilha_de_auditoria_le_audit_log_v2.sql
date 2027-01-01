-- L09-056: a tela de Audit Trail le `audit_log_safe`, que so enxergava
-- `audit_events` (0 linhas em 27/12/2026); o que e gravado esta em `audit_log_v2`
-- (801 linhas). A view passa a unir as duas e continua security_invoker: quem le
-- o que segue decidido pela RLS de cada tabela (audit_log_v2: 20261228400900).

-- `ip_address` e inet em producao e text no historico do repo: os dois ramos sao
-- normalizados para inet, e o DROP permite trocar o tipo da coluna da view.
-- Volta: docs/db/voltas/20261228300300_trilha_de_auditoria_le_audit_log_v2.sql
DROP VIEW IF EXISTS public.audit_log_safe;
CREATE VIEW public.audit_log_safe WITH (security_invoker = true) AS
  SELECT ae.id,
         ae.workspace_id,
         ae.user_id,
         ae.event_type AS action,
         ae.resource_type AS resource,
         ae.resource_id,
         CASE WHEN pg_input_is_valid(ae.ip_address::text, 'inet') THEN ae.ip_address::text::inet END AS ip_address,
         ae.created_at
    FROM public.audit_events ae
   WHERE ae.workspace_id IS NULL
      OR ae.workspace_id IN (
           SELECT wm.workspace_id FROM public.workspace_members wm
            WHERE wm.user_id = auth.uid())
  UNION ALL
  SELECT v.id,
         v.workspace_id,
         v.user_id,
         v.action,
         COALESCE(v.entity_type, v.resource_type) AS resource,
         COALESCE(v.resource_id, v.entity_id) AS resource_id,
         CASE WHEN pg_input_is_valid(v.ip_address, 'inet') THEN v.ip_address::inet END AS ip_address,
         v.created_at
    FROM public.audit_log_v2 v;

REVOKE ALL ON public.audit_log_safe FROM anon;
GRANT SELECT ON public.audit_log_safe TO authenticated, service_role;
