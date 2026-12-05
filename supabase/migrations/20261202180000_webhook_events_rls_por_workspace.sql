-- Etapa 065 (INT-01): webhook_events deixa de aceitar "basta estar logado".
--
-- Estado real (lido no historico de migrations):
--   * 20260405220001: policy "webhook_events_all" FOR ALL USING (auth.uid() IS NOT NULL)  -> global, sem tenant
--   * 20260724000003 (CALL apply_workspace_rls): cria webhook_events_admin_workspace (FOR ALL,
--     owner/admin) e webhook_events_member_read (FOR SELECT, membro do workspace)
--   * 20261121120000: webhook_events_member_select / member_insert (workspace do usuario)
--
-- O buraco e a "webhook_events_all": e permissiva e as policies se somam em OR, entao ela anula todo
-- o isolamento por workspace que veio depois. Remover apenas ela preserva o que ja esta correto.
--
-- A edge webhook-receiver grava com service_role e os nomes aqui nao batem com '_all',
-- entao a ingestao nao e afetada.

DROP POLICY IF EXISTS "webhook_events_all" ON public.webhook_events;

DROP POLICY IF EXISTS "webhook_events_update" ON public.webhook_events;
CREATE POLICY "webhook_events_update" ON public.webhook_events
  FOR UPDATE TO authenticated
  USING (workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())))
  WITH CHECK (workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())));

DROP POLICY IF EXISTS "webhook_events_delete" ON public.webhook_events;
CREATE POLICY "webhook_events_delete" ON public.webhook_events
  FOR DELETE TO authenticated
  USING (workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())));

COMMENT ON POLICY "webhook_events_member_select" ON public.webhook_events IS
  'Etapa 065: membro do workspace do evento. Substitui a "webhook_events_all" (auth.uid() IS NOT NULL).';
