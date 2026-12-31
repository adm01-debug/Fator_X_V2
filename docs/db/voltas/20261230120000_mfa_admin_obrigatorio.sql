-- Volta de 20261230120000_mfa_admin_obrigatorio.sql (etapa 2 do 2FA de administrador).
-- Devolve as duas versoes de is_workspace_admin ao estado vigente no repositorio antes
-- dela: 20261202210000_is_workspace_admin_fonte_unica.sql (sobrecarga de 2 argumentos,
-- com os ramos workspaces.owner_id e workspace_members.role) e a versao de 1 argumento
-- que ja estava viva (catalogo user_roles.role_key), sem exigencia de segundo fator.
--
-- Nao apaga dado, nao mexe em grant nem em policy: so reescreve os corpos das funcoes.
-- Nada aqui devolve acesso a visitante: auth.uid() continua obrigatorio.

BEGIN;

CREATE OR REPLACE FUNCTION public.is_workspace_admin(_user_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR _user_id IS DISTINCT FROM auth.uid()) THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.user_roles AS ur
    WHERE ur.user_id = _user_id AND ur.role_key = 'workspace_admin'
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.is_workspace_admin(_user_id uuid, _workspace_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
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

COMMIT;
