-- Volta da 20261227160103_funcoes_que_sempre_falhavam.sql.
--
-- A mudanca reescreveu funcoes que davam erro sempre (coluna, cast ou schema faltando).
-- Dessas, 9 ja existiam antes: devolver o texto velho devolveria o defeito, entao o
-- corpo novo fica. O que esta volta desfaz e o que NASCEU nesta mudanca:
--   create_api_key_bcrypt, hash_api_key_bcrypt, verify_api_key_bcrypt, get_asset_summary,
--   get_bcp_summary, get_change_summary, get_ir_summary, get_secrets_status_summary,
--   get_vendor_summary
-- Apaga-las devolve o banco ao estado anterior: os grants que a mudanca fez vao junto
-- com a funcao. Nenhuma tabela e criada, nenhum dado e apagado.
--
-- Se depois delas alguem precisar de novo, a mudanca original esta no repositorio.

BEGIN;

DROP FUNCTION IF EXISTS public.get_vendor_summary(uuid);
DROP FUNCTION IF EXISTS public.get_secrets_status_summary(uuid);
DROP FUNCTION IF EXISTS public.get_ir_summary(uuid);
DROP FUNCTION IF EXISTS public.get_change_summary(uuid);
DROP FUNCTION IF EXISTS public.get_bcp_summary(uuid);
DROP FUNCTION IF EXISTS public.get_asset_summary(uuid);
DROP FUNCTION IF EXISTS public.verify_api_key_bcrypt(text, text);
DROP FUNCTION IF EXISTS public.hash_api_key_bcrypt(text);
DROP FUNCTION IF EXISTS public.create_api_key_bcrypt(uuid, text, text[], uuid, uuid);

COMMIT;
