CREATE OR REPLACE FUNCTION public.ia_credito_hash(l ia_credito_lancamento)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT encode(extensions.digest(jsonb_build_array(
    l.hash_anterior, l.id, l.dp_colaborador_id, l.tipo, l.tokens, l.referencia, l.sistema_origem, l.funcao,
    l.agente_id, l.modelo, l.custo_usd::text, l.competencia::text, l.feito_por, l.motivo,
    to_char(l.criado_em AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.US'))::text, 'sha256'), 'hex');
$function$
