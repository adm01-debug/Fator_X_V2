-- Etapa 194 do docs/qa/04-PLANO.md (achado D-12).
--
-- O CHECK de `vendors.status` tem quatro estados e so tres eram alcancaveis:
-- `assess_vendor` e `offboard_vendor` cobrem `under_review`/`offboarded`, e
-- `'suspended'` nao era gravado por NADA — a tela oferecia o filtro "Suspensos",
-- que sempre devolvia lista vazia, e nao existia a acao de suspender.
--
-- Suspender e REVERSIVEL (diferente de descomissionar), entao vem em par:
-- `suspend_vendor` e `reactivate_vendor`. As duas copiam a guarda das RPCs que ja
-- existem — `is_workspace_admin(auth.uid(), v_ws)` + auditoria em `audit_log` —
-- em vez de inventar outra, e nunca editam a migration ja aplicada que criou
-- `offboard_vendor`.

CREATE OR REPLACE FUNCTION public.suspend_vendor(p_vendor_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ws UUID;
  v_status TEXT;
BEGIN
  SELECT workspace_id, status INTO v_ws, v_status FROM public.vendors WHERE id = p_vendor_id;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'vendor not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_ws) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  IF v_status = 'offboarded' THEN
    RAISE EXCEPTION 'vendor offboarded: cant be suspended';
  END IF;
  IF p_reason IS NOT NULL AND length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'reason must not be blank';
  END IF;

  UPDATE public.vendors
    SET status = 'suspended',
        notes = COALESCE(NULLIF(btrim(p_reason), ''), notes),
        updated_at = now()
    WHERE id = p_vendor_id;

  -- Trilha: `audit_log` NAO serve aqui. Medido em producao, ele tem o trigger
  -- `trg_audit_log_partition` que roda `create_partition_if_not_exists(...)`, e essa
  -- funcao faz DDL (`CREATE TABLE ... PARTITION OF`). Em funcao chamada por RPC o
  -- proprio Postgres aborta com 55006 ("cannot CREATE TABLE .. PARTITION OF
  -- "audit_log" because it is being used by active queries in this session") e um
  -- INSERT simples quebra a transacao. `audit_log_v2` e a tabela particionada de
  -- verdade (particoes ate 2027_12) e aceita a linha.
  INSERT INTO public.audit_log_v2(user_id, workspace_id, action, resource_type, resource_id, reason, metadata)
  VALUES (auth.uid(), v_ws, 'vendor.suspended', 'vendor', p_vendor_id::text, p_reason,
          jsonb_build_object('previous_status', v_status));
END;
$function$;

CREATE OR REPLACE FUNCTION public.reactivate_vendor(p_vendor_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ws UUID;
  v_status TEXT;
BEGIN
  SELECT workspace_id, status INTO v_ws, v_status FROM public.vendors WHERE id = p_vendor_id;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'vendor not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_ws) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  IF v_status <> 'suspended' THEN
    RAISE EXCEPTION 'vendor not suspended (status=%)', v_status;
  END IF;

  UPDATE public.vendors
    SET status = 'active',
        notes = COALESCE(p_notes, notes),
        updated_at = now()
    WHERE id = p_vendor_id;

  INSERT INTO public.audit_log_v2(user_id, workspace_id, action, resource_type, resource_id, reason)
  VALUES (auth.uid(), v_ws, 'vendor.reactivated', 'vendor', p_vendor_id::text, p_notes);
END;
$function$;

REVOKE ALL ON FUNCTION public.suspend_vendor(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reactivate_vendor(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.suspend_vendor(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reactivate_vendor(uuid, text) TO authenticated, service_role;

-- Tipos gerados (src/integrations/supabase/types.ts) para as duas RPCs.
COMMENT ON FUNCTION public.suspend_vendor(uuid, text) IS 'Suspende fornecedor (reversível). Etapa 194 — docs/qa/04-PLANO.md';
COMMENT ON FUNCTION public.reactivate_vendor(uuid, text) IS 'Reativa fornecedor suspenso. Etapa 194 — docs/qa/04-PLANO.md';
