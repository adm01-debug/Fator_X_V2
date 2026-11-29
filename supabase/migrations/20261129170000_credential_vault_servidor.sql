-- COFRE DE CREDENCIAIS ERA DECIFRAVEL POR QUALQUER VISITANTE.
--
-- `src/services/credentialVaultService.ts` derivava a chave AES de uma
-- constante escrita no proprio bundle publico:
--
--   seed = 'nexus-vault-master-key-v1' + '-promo-brindes-2026'
--   salt = 'nexus-vault-salt-v1'
--
-- Qualquer pessoa que abrisse o site no navegador derivava a mesma chave
-- (PBKDF2, 100k) e decifrava todas as linhas de `credential_vault`. O cofre
-- tinha 0 linhas na data desta migration (sondado), entao nao ha dado a migrar.
--
-- Correcao: a cifra passa para o banco, via Supabase Vault (schema `vault` ja
-- instalado). A chave mestra fica no servidor e nunca chega ao cliente; o
-- navegador so ve o id do segredo e um booleano de existencia.
--
-- Contrato preservado: `encrypted_data` continua sendo o que a UI le. Ele passa
-- a guardar o UUID do segredo no Vault (prefixo `vault:<uuid>`), e nao mais
-- base64 de AES-GCM com chave publica.

CREATE OR REPLACE FUNCTION public.vault_create_credential(_name text, _plaintext text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public', 'vault'
AS $fn$
DECLARE
  _id uuid;
BEGIN
  IF _plaintext IS NULL OR length(_plaintext) = 0 THEN
    RAISE EXCEPTION 'credencial vazia';
  END IF;
  _id := vault.create_secret(_plaintext, _name, 'credential_vault');
  RETURN 'vault:' || _id::text;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.vault_read_credential(_ref text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public', 'vault'
AS $fn$
DECLARE
  _id uuid;
  _out text;
BEGIN
  IF _ref IS NULL OR _ref NOT LIKE 'vault:%' THEN
    RETURN NULL;
  END IF;
  _id := substring(_ref FROM 7)::uuid;
  SELECT ds.decrypted_secret INTO _out FROM vault.decrypted_secrets ds WHERE ds.id = _id;
  RETURN _out;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.vault_update_credential(_ref text, _plaintext text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public', 'vault'
AS $fn$
DECLARE
  _id uuid;
BEGIN
  IF _ref IS NULL OR _ref NOT LIKE 'vault:%' THEN
    RAISE EXCEPTION 'referencia de credencial invalida';
  END IF;
  _id := substring(_ref FROM 7)::uuid;
  PERFORM vault.update_secret(_id, _plaintext, NULL, 'credential_vault');
  RETURN 'vault:' || _id::text;
END;
$fn$;

-- Somente usuarios autenticados. anon nao lê nem escreve segredo.
REVOKE ALL ON FUNCTION public.vault_create_credential(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.vault_read_credential(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.vault_update_credential(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vault_create_credential(text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vault_read_credential(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vault_update_credential(text, text) TO authenticated, service_role;
