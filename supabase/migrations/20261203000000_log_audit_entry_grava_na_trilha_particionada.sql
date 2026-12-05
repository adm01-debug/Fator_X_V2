-- Etapa 061 do docs/qa/04-PLANO.md — trilha de auditoria: a RPC publica log_audit_entry
-- gravava em public.audit_log, que NAO e particionada mas tem o trigger
-- trg_audit_log_partition (BEFORE INSERT) chamando create_partition_if_not_exists.
--
-- Medido em producao (prova em funcao temporaria, removida depois):
--   INSERT INTO public.audit_log(...)  -> 55006
--   "cannot CREATE TABLE .. PARTITION OF "audit_log" because it is being used by
--    active queries in this session"
-- Ou seja: TODA chamada a log_audit_entry falhava, e com ela qualquer RPC ou trigger
-- que auditasse (skill-harvester, notes, notebooks, templates de nota).
--
-- public.audit_log_v2 e a trilha PARTICIONADA real (16 particoes, 2026-09 a 2027-12,
-- sem trigger de particao). Medido: INSERT nela -> OK.
--
-- Esta migration so troca o destino da funcao; nao toca em dados, nao move linhas de
-- audit_log (legado, 2 linhas) e nao remove o trigger. Corpo identico em tudo o mais
-- (SECURITY DEFINER, search_path, auth.uid(), grants da 20261114094500).

CREATE OR REPLACE FUNCTION public.log_audit_entry(
  p_action TEXT,
  p_entity_type TEXT,
  p_entity_id UUID DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::JSONB
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), p_action, p_entity_type, p_entity_id, p_metadata);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.log_audit_entry(TEXT, TEXT, UUID, JSONB) FROM anon;
GRANT EXECUTE ON FUNCTION public.log_audit_entry(TEXT, TEXT, UUID, JSONB) TO authenticated;
