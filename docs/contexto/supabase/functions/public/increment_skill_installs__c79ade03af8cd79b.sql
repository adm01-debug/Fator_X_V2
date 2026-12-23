CREATE OR REPLACE FUNCTION public.increment_skill_installs(p_skill_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  -- Fora do servidor, so conta instalacao que pertence ao proprio chamador.
  IF v_uid IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.agent_installed_skills ais
    JOIN public.agents a ON a.id = ais.agent_id
    WHERE ais.skill_id = p_skill_id
      AND (
        a.user_id = v_uid
        OR a.workspace_id IN (SELECT public.get_user_workspace_ids(v_uid))
      )
  ) THEN
    RETURN;  -- silencioso: contador e metrica, nao acao de negocio
  END IF;

  UPDATE public.skill_registry
     SET install_count = install_count + 1
   WHERE id = p_skill_id;
END;
$function$
