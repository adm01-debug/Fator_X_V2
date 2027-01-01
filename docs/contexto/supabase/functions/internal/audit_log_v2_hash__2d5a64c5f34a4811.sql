CREATE OR REPLACE FUNCTION internal.audit_log_v2_hash(r audit_log_v2)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog'
AS $function$
  SELECT encode(sha256(convert_to(jsonb_build_array(
    r.prev_hash, r.chain_seq, r.id, r.user_id, r.workspace_id, r.action, r.resource_type,
    r.resource_id, r.resource_name, r.reason, r.status, r.metadata, r.ip_address,
    r.user_agent, extract(epoch FROM r.created_at), r.entity_id, r.entity_type)::text, 'UTF8')), 'hex')
$function$
