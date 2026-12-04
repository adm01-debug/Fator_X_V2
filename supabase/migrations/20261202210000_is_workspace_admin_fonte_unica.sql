-- Etapa 080 do docs/qa/04-PLANO.md (RBAC-06 e RBAC-08).
--
-- A sobrecarga is_workspace_admin(uuid, uuid) respondia `true` por TRES caminhos em OR:
--   1. workspaces.owner_id                 -> propriedade do workspace, conceito diferente de papel: fica
--   2. workspace_members.role              -> fonte escolhida no ADR-007 (079): fica
--   3. user_roles.role_key                 -> SAI
--
-- O ramo 3 e o que fazia "remover membro" nao remover privilegio (RBAC-08, teamsService apaga so de
-- workspace_members) e carregava valores que a FK para roles(key) torna impossiveis como 'owner'/'admin'.
--
-- Medido em producao antes de escrever isto: nao existe nenhuma pessoa cujo UNICO admin seja o ramo 3.
-- A unica linha de workspace_members fora de (owner, admin) e `workspace_admin` de um user_id que nao
-- existe em auth.users (linha orfa de seed), num workspace que nao tem nenhum admin pelo ramo 2.
-- Igualar o vocabulario daria admin a essa orfa por nada; ela fica como esta e o CHECK da etapa 081 a trata.
--
-- Reverter: reaplicar o bloco de 20260905120000_rls_complete_reconciliation.sql:47-66 (tres ramos).

CREATE OR REPLACE FUNCTION public.is_workspace_admin(_user_id uuid, _workspace_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR _user_id IS DISTINCT FROM auth.uid()) THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.workspaces AS w
    WHERE w.id = _workspace_id AND w.owner_id = _user_id
  ) OR EXISTS (
    SELECT 1 FROM public.workspace_members AS wm
    WHERE wm.workspace_id = _workspace_id
      AND wm.user_id = _user_id
      AND wm.role IN ('owner', 'admin')
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.is_workspace_admin(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_workspace_admin(uuid, uuid) TO authenticated, service_role;
