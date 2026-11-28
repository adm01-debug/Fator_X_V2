-- S7 do docs/AUDITORIA-BACKEND-SENIOR.md: oncall_schedule aceitava linha sem workspace.
-- Estado real da policy em producao (pg_policies):
--   INSERT: (workspace_id IN (get_user_workspace_ids(auth.uid())))
--           OR (workspace_id IS NULL AND user_id = auth.uid())
--   UPDATE: (workspace_id IN (...)) OR (user_id = auth.uid())
-- O ramo IS NULL deixa o proprio usuario criar um plantao orfao de workspace, e o
-- UPDATE permite que ele mova a linha para qualquer workspace (o WITH CHECK nao
-- redeclarava o escopo de workspace). Sem workspace, as consultas de plantao por
-- workspace simplesmente nao acham o registro -- o dado existe e ninguem enxerga.
--
-- Correcao: exige workspace do usuario em INSERT/UPDATE (WITH CHECK), mantendo a
-- leitura e a exclusao como estao.

DROP POLICY IF EXISTS "oncall_schedule_member_insert" ON public.oncall_schedule;
CREATE POLICY "oncall_schedule_member_insert"
  ON public.oncall_schedule
  FOR INSERT
  TO authenticated
  WITH CHECK (
    workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))
    AND user_id = auth.uid()
  );

DROP POLICY IF EXISTS "oncall_schedule_member_update" ON public.oncall_schedule;
CREATE POLICY "oncall_schedule_member_update"
  ON public.oncall_schedule
  FOR UPDATE
  TO authenticated
  USING (
    workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))
    OR user_id = auth.uid()
  )
  WITH CHECK (
    workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))
  );

COMMENT ON POLICY "oncall_schedule_member_insert" ON public.oncall_schedule IS
  'S7: plantao precisa de workspace do proprio usuario; ramo IS NULL removido.';
COMMENT ON POLICY "oncall_schedule_member_update" ON public.oncall_schedule IS
  'S7: UPDATE nao pode mover a linha para workspace de terceiro.';
