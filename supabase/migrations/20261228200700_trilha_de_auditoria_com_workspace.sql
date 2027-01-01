-- L10-062 / L10-050 (trilha):
--  * `audit_log_v2` sem `workspace_id` em nenhuma linha;
--  * o INSERT da UI em `audit_log` falhava sempre: sem policy, sem as colunas
--    status/reason/resource_name, e um trigger tentava criar particao numa
--    tabela que nao e particionada.
-- O segredo copiado pelo `audit_trigger_fn` (L10-092) sai em 20261228400900. O
-- workspace e preenchido por trigger na propria trilha, que vale qualquer que
-- seja o corpo de quem grava. O nome o faz disparar antes do encadeamento de
-- hash (`trg_audit_log_v2_cadeia`), que inclui `workspace_id`.

-- Volta: docs/db/voltas/20261228200700_trilha_de_auditoria_com_workspace.sql
CREATE OR REPLACE FUNCTION public.audit_log_v2_preencher_workspace()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_ws uuid;
BEGIN
  IF NEW.workspace_id IS NULL AND pg_input_is_valid(NEW.metadata->>'workspace_id', 'uuid') THEN
    v_ws := (NEW.metadata->>'workspace_id')::uuid;
    -- metadata pode vir do cliente: so vale o workspace do proprio autor.
    IF NEW.user_id IS NULL
       OR EXISTS (SELECT 1 FROM public.workspace_members AS wm
                   WHERE wm.workspace_id = v_ws AND wm.user_id = NEW.user_id)
       OR EXISTS (SELECT 1 FROM public.workspaces AS w
                   WHERE w.id = v_ws AND w.owner_id = NEW.user_id) THEN
      NEW.workspace_id := v_ws;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.audit_log_v2_preencher_workspace() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_audit_log_v2_a_workspace ON public.audit_log_v2;
CREATE TRIGGER trg_audit_log_v2_a_workspace
  BEFORE INSERT ON public.audit_log_v2
  FOR EACH ROW EXECUTE FUNCTION public.audit_log_v2_preencher_workspace();

CREATE OR REPLACE FUNCTION public.log_audit_entry(p_action text, p_entity_type text, p_entity_id uuid DEFAULT NULL::uuid, p_metadata jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ws uuid;
BEGIN
  IF pg_input_is_valid(p_metadata->>'workspace_id', 'uuid') THEN
    v_ws := (p_metadata->>'workspace_id')::uuid;
    IF auth.uid() IS NOT NULL
       AND v_ws NOT IN (SELECT public.get_user_workspace_ids(auth.uid())) THEN
      v_ws := NULL;
    END IF;
  END IF;

  -- Sem workspace informado, vale o unico do autor; com mais de um, fica nulo.
  IF v_ws IS NULL AND auth.uid() IS NOT NULL THEN
    SELECT (array_agg(w))[1] INTO v_ws
      FROM public.get_user_workspace_ids(auth.uid()) AS w
    HAVING count(*) = 1;
  END IF;

  INSERT INTO public.audit_log_v2 (user_id, workspace_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), v_ws, p_action, p_entity_type, p_entity_id, p_entity_type, p_metadata);
END;
$function$;

-- Linhas ja gravadas: o workspace esta no proprio metadata. Mesma regra do
-- trigger (metadata pode vir do cliente). Linha ja encadeada por hash
-- (20261228401400) nao e tocada, para uma reaplicacao nao quebrar a cadeia.
UPDATE public.audit_log_v2 AS a
   SET workspace_id = (a.metadata->>'workspace_id')::uuid
 WHERE a.workspace_id IS NULL
   AND pg_input_is_valid(a.metadata->>'workspace_id', 'uuid')
   AND to_jsonb(a)->>'row_hash' IS NULL
   AND (a.user_id IS NULL
        OR EXISTS (SELECT 1 FROM public.workspace_members AS wm
                    WHERE wm.workspace_id::text = lower(a.metadata->>'workspace_id')
                      AND wm.user_id = a.user_id)
        OR EXISTS (SELECT 1 FROM public.workspaces AS w
                    WHERE w.id::text = lower(a.metadata->>'workspace_id')
                      AND w.owner_id = a.user_id));

DROP TRIGGER IF EXISTS trg_audit_log_partition ON public.audit_log;

ALTER TABLE public.audit_log
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS reason text,
  ADD COLUMN IF NOT EXISTS resource_name text;

DROP POLICY IF EXISTS audit_log_autor_insert ON public.audit_log;
CREATE POLICY audit_log_autor_insert ON public.audit_log
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND user_email IS NULL
    AND (workspace_id IS NULL
         OR workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))))
  );

-- A tela de Audit Trail le `audit_log_v2`, nao `audit_log`: espelha o registro.
CREATE OR REPLACE FUNCTION public.espelhar_audit_log_na_trilha()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.audit_log_v2
    (user_id, workspace_id, action, entity_type, resource_type, resource_id,
     resource_name, reason, status, metadata, user_agent)
  VALUES
    (NEW.user_id, NEW.workspace_id, NEW.action, NEW.resource_type,
     COALESCE(NEW.resource_type, 'desconhecido'), NEW.resource_id, NEW.resource_name,
     NEW.reason, COALESCE(NEW.status, 'success'), COALESCE(NEW.metadata, '{}'::jsonb),
     NEW.user_agent);
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'espelhar_audit_log_na_trilha falhou: %', SQLERRM;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.espelhar_audit_log_na_trilha() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_audit_log_espelho ON public.audit_log;
CREATE TRIGGER trg_audit_log_espelho
  AFTER INSERT ON public.audit_log
  FOR EACH ROW
  WHEN (NEW.user_id IS NOT NULL AND NEW.action IS NOT NULL)
  EXECUTE FUNCTION public.espelhar_audit_log_na_trilha();
