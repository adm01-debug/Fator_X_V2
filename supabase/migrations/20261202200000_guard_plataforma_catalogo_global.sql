-- Etapa 077 do docs/qa/04-PLANO.md (TEN-05).
--
-- As duas superficies de escrita em catalogo GLOBAL (skill_harvest_* e openclaw_agent_templates)
-- eram guardadas por public.is_workspace_admin(uuid), a variante de 1 argumento, que so consulta
-- user_roles.role_key = 'workspace_admin' sem olhar workspace: admin de qualquer inquilino passava.
-- Como nao existe workspace a passar nessas tabelas, a resposta e um predicado de PLATAFORMA.

CREATE TABLE IF NOT EXISTS public.platform_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_admins FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.platform_admins FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.platform_admins TO service_role;
GRANT INSERT, UPDATE, DELETE ON TABLE public.platform_admins TO service_role;

COMMENT ON TABLE public.platform_admins IS
  'Quem administra o catalogo global (todos os inquilinos). Escrita so por service_role; '
  'nenhuma policy: sem policy, authenticated nao ve nada.';

CREATE OR REPLACE FUNCTION public.is_platform_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  SELECT _user_id IS NOT NULL
     AND (
       EXISTS (SELECT 1 FROM public.platform_admins AS pa WHERE pa.user_id = _user_id)
       -- honra a intencao das policies que ja citam este role_key, sem depender dele
       OR EXISTS (
         SELECT 1 FROM public.user_roles AS ur
         WHERE ur.user_id = _user_id AND ur.role_key = 'platform_admin'
       )
     );
$function$;

REVOKE EXECUTE ON FUNCTION public.is_platform_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_platform_admin(uuid) TO authenticated, service_role;

-- As 3 policies de escrita passam a exigir o predicado de plataforma; a de leitura fica como esta.
DROP POLICY IF EXISTS "templates_admin_insert" ON public.openclaw_agent_templates;
CREATE POLICY "templates_admin_insert"
  ON public.openclaw_agent_templates FOR INSERT
  TO authenticated WITH CHECK (public.is_platform_admin(auth.uid()));

DROP POLICY IF EXISTS "templates_admin_update" ON public.openclaw_agent_templates;
CREATE POLICY "templates_admin_update"
  ON public.openclaw_agent_templates FOR UPDATE
  TO authenticated
  USING (public.is_platform_admin(auth.uid()))
  WITH CHECK (public.is_platform_admin(auth.uid()));

DROP POLICY IF EXISTS "templates_admin_delete" ON public.openclaw_agent_templates;
CREATE POLICY "templates_admin_delete"
  ON public.openclaw_agent_templates FOR DELETE
  TO authenticated USING (public.is_platform_admin(auth.uid()));
