CREATE OR REPLACE FUNCTION public.audit_trigger_fn()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  ws_id UUID;
  row_id TEXT;
  -- Valor de segredo nunca entra na trilha.
  segredos CONSTANT text[] := ARRAY['key_value', 'encrypted_value', 'webhook_secret',
    'secret', 'api_key', 'token', 'access_token', 'refresh_token', 'password'];
BEGIN
  -- Sem sessão (job, migration, service_role sem claim de usuário) não há autor
  -- a registrar: `user_id` é NOT NULL nas duas trilhas.
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    ws_id := COALESCE((to_jsonb(OLD))->>'workspace_id', NULL)::UUID;
    row_id := (to_jsonb(OLD))->>'id';
  ELSE
    ws_id := COALESCE((to_jsonb(NEW))->>'workspace_id', NULL)::UUID;
    row_id := (to_jsonb(NEW))->>'id';
  END IF;

  -- `resource_type` é NOT NULL na trilha: sem ele o INSERT quebra a auditoria em vez
  -- de gravá-la, e o trigger derruba a transação da tabela auditada.
  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (
    auth.uid(),
    TG_OP || '.' || TG_TABLE_NAME,
    TG_TABLE_NAME,
    TG_TABLE_NAME,
    row_id,
    jsonb_build_object(
      'workspace_id', ws_id,
      'old_value', CASE TG_OP WHEN 'INSERT' THEN NULL ELSE to_jsonb(OLD) - segredos END,
      'new_value', CASE TG_OP WHEN 'DELETE' THEN NULL ELSE to_jsonb(NEW) - segredos END
    )
  );
  RETURN COALESCE(NEW, OLD);
END;
$function$
