-- VOLTA de 20261228300300_trilha_de_auditoria_le_audit_log_v2.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- O que NAO se desfaz: nada. A view volta a ler so audit_events (definicao de
-- 20260522143348, conferida contra a producao antes da migration).
BEGIN;
DROP VIEW IF EXISTS public.audit_log_safe;
CREATE VIEW public.audit_log_safe WITH (security_invoker = true) AS
  SELECT ae.id,
         ae.workspace_id,
         ae.user_id,
         ae.event_type AS action,
         ae.resource_type AS resource,
         ae.resource_id,
         ae.ip_address,
         ae.created_at
    FROM public.audit_events ae
   WHERE ae.workspace_id IS NULL
      OR ae.workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid());
-- Permissoes: a volta NAO reabre o acesso a visitante sem login que a
-- migration fechou (que era o conserto L09-056). Fica so quem ja tem login.
REVOKE ALL ON public.audit_log_safe FROM PUBLIC, anon;
GRANT SELECT ON public.audit_log_safe TO authenticated, service_role;
COMMIT;