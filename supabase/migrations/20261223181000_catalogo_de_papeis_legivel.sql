-- RBAC: catalogo global de papeis volta a ser legivel e escrita vira so de admin.
--
-- Medido em producao (qdlnzopxrlsoljcrcmzv) em 23/12/2026:
--
--   select count(*), count(workspace_id), count(user_id) from public.roles;
--     -> 6 linhas, 0 com workspace_id, 0 com user_id
--   idem public.role_permissions -> 106 linhas, 0 e 0
--
-- As duas tabelas sao catalogo GLOBAL (workspace_id e user_id sempre NULL), mas
-- as policies de leitura exigiam casar workspace ou usuario:
--
--   roles_member_select / role_permissions_member_select
--     USING (workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))
--            OR user_id = auth.uid())
--
-- `NULL IN (...)` e `NULL = uid` nunca sao verdadeiros, entao nenhuma sessao
-- autenticada lia uma linha sequer -- e todo guard de rota que depende de
-- permissao vinda do catalogo fica sem dado.
--
-- No mesmo lugar, as policies de escrita aceitavam `user_id = auth.uid()` como
-- alternativa ao admin, ou seja: membro comum de um workspace podia inserir,
-- alterar e apagar configuracao de RBAC desde que carimbasse o proprio user_id.
--
-- Correcao:
--   SELECT  -> linha de catalogo (workspace_id IS NULL) liberada para sessao
--              autenticada que seja membro de ALGUM workspace; linha com
--              workspace_id continua restrita ao workspace do usuario. `anon`
--              segue sem acesso.
--              Decisao: exigir a membresia (EXISTS em public.workspace_members)
--              em vez de liberar o catalogo para todo `authenticated`, para que
--              usuario sem nenhum workspace continue lendo 0 linhas, como antes.
--              Medido em 23/12/2026: 12 workspaces, 12 linhas em
--              workspace_members e 0 dono de workspace sem linha de membro, ou
--              seja, ninguem que hoje enxerga o produto perde o catalogo.
--   ESCRITA -> so is_workspace_admin(auth.uid(), workspace_id). Como a funcao
--              devolve false para workspace_id NULL, o catalogo global passa a
--              ser gravavel apenas por `service_role` (migration, cron, edge),
--              que ignora RLS.
--
-- Reverter: reaplicar os quais/with_check listados acima nas oito policies.

BEGIN;

-- ── public.roles ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS roles_member_select ON public.roles;
CREATE POLICY roles_member_select ON public.roles FOR SELECT TO authenticated
  USING (
    (
      workspace_id IS NULL
      AND EXISTS (
        SELECT 1 FROM public.workspace_members wm
        WHERE wm.user_id = (SELECT auth.uid())
      )
    )
    OR workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid())))
  );

DROP POLICY IF EXISTS roles_member_insert ON public.roles;
CREATE POLICY roles_member_insert ON public.roles FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_admin((SELECT auth.uid()), workspace_id));

DROP POLICY IF EXISTS roles_member_update ON public.roles;
CREATE POLICY roles_member_update ON public.roles FOR UPDATE TO authenticated
  USING (public.is_workspace_admin((SELECT auth.uid()), workspace_id))
  WITH CHECK (public.is_workspace_admin((SELECT auth.uid()), workspace_id));

DROP POLICY IF EXISTS roles_member_delete ON public.roles;
CREATE POLICY roles_member_delete ON public.roles FOR DELETE TO authenticated
  USING (public.is_workspace_admin((SELECT auth.uid()), workspace_id));

-- ── public.role_permissions ─────────────────────────────────────────────────
DROP POLICY IF EXISTS role_permissions_member_select ON public.role_permissions;
CREATE POLICY role_permissions_member_select ON public.role_permissions FOR SELECT TO authenticated
  USING (
    (
      workspace_id IS NULL
      AND EXISTS (
        SELECT 1 FROM public.workspace_members wm
        WHERE wm.user_id = (SELECT auth.uid())
      )
    )
    OR workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid())))
  );

DROP POLICY IF EXISTS role_permissions_member_insert ON public.role_permissions;
CREATE POLICY role_permissions_member_insert ON public.role_permissions FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_admin((SELECT auth.uid()), workspace_id));

DROP POLICY IF EXISTS role_permissions_member_update ON public.role_permissions;
CREATE POLICY role_permissions_member_update ON public.role_permissions FOR UPDATE TO authenticated
  USING (public.is_workspace_admin((SELECT auth.uid()), workspace_id))
  WITH CHECK (public.is_workspace_admin((SELECT auth.uid()), workspace_id));

DROP POLICY IF EXISTS role_permissions_member_delete ON public.role_permissions;
CREATE POLICY role_permissions_member_delete ON public.role_permissions FOR DELETE TO authenticated
  USING (public.is_workspace_admin((SELECT auth.uid()), workspace_id));

COMMIT;
