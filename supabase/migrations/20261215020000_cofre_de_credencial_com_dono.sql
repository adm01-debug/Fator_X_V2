-- Etapa P17b/A04 — funções do cofre não checavam dono nem workspace.
--
-- `vault_create/read/update_credential` eram SECURITY DEFINER e executáveis por
-- qualquer `authenticated`: quem tivesse o identificador `vault:<uuid>` lia ou
-- sobrescrevia o segredo de OUTRO workspace, e qualquer membro criava segredo
-- novo. A tabela `credential_vault` tem RLS por workspace (20260724000002), mas
-- as funções do cofre a ignoravam.
--
-- Correção: a associação segredo→workspace é o próprio `encrypted_data` de
-- `credential_vault`. Ler exige ser membro do workspace da credencial; criar e
-- sobrescrever exigem administrador. Chamada de `service_role` (edge/cron) passa
-- direto, como antes. Sem linha associada, só `service_role` alcança o segredo —
-- é o caso do retorno de `vault_create_credential`, que é gravado na tabela logo
-- em seguida pelo mesmo administrador.

CREATE OR REPLACE FUNCTION public.vault_caller_is_service()
RETURNS boolean
LANGUAGE sql
STABLE
AS $fn$
  SELECT coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role';
$fn$;

REVOKE ALL ON FUNCTION public.vault_caller_is_service() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.vault_caller_can_read(_ref text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT public.vault_caller_is_service()
      OR EXISTS (
        SELECT 1
        FROM public.credential_vault cv
        JOIN public.workspace_members wm
          ON wm.workspace_id = cv.workspace_id
        WHERE cv.encrypted_data = _ref
          AND wm.user_id = auth.uid()
      );
$fn$;

CREATE OR REPLACE FUNCTION public.vault_caller_can_write(_ref text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT public.vault_caller_is_service()
      OR EXISTS (
        SELECT 1
        FROM public.credential_vault cv
        JOIN public.workspace_members wm
          ON wm.workspace_id = cv.workspace_id
        WHERE cv.encrypted_data = _ref
          AND wm.user_id = auth.uid()
          AND wm.role IN ('owner', 'admin')
      );
$fn$;

CREATE OR REPLACE FUNCTION public.vault_caller_manages_a_workspace()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT public.vault_caller_is_service()
      OR EXISTS (
        SELECT 1
        FROM public.workspace_members wm
        WHERE wm.user_id = auth.uid()
          AND wm.role IN ('owner', 'admin')
      );
$fn$;

REVOKE ALL ON FUNCTION public.vault_caller_can_read(text) FROM PUBLIC, anon;
<<<<<<< HEAD

REVOKE ALL ON FUNCTION public.vault_caller_can_write(text) FROM PUBLIC, anon;

=======
REVOKE ALL ON FUNCTION public.vault_caller_can_write(text) FROM PUBLIC, anon;
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
REVOKE ALL ON FUNCTION public.vault_caller_manages_a_workspace() FROM PUBLIC, anon;

-- ── create: exige administrador ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.vault_create_credential(_name text, _plaintext text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public', 'vault'
AS $fn$
DECLARE
  _id uuid;
BEGIN
  IF NOT public.vault_caller_manages_a_workspace() THEN
    RAISE EXCEPTION 'somente administrador de workspace cria segredo'
      USING ERRCODE = '42501';
  END IF;
  IF _plaintext IS NULL OR length(_plaintext) = 0 THEN
    RAISE EXCEPTION 'credencial vazia';
  END IF;
  _id := vault.create_secret(_plaintext, _name, 'credential_vault');
  RETURN 'vault:' || _id::text;
END;
$fn$;

-- ── read: exige vínculo com o workspace da credencial ──────────────────────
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
  IF NOT public.vault_caller_can_read(_ref) THEN
    RAISE EXCEPTION 'sem acesso ao segredo deste workspace' USING ERRCODE = '42501';
  END IF;
  _id := substring(_ref FROM 7)::uuid;
  SELECT ds.decrypted_secret INTO _out FROM vault.decrypted_secrets ds WHERE ds.id = _id;
  RETURN _out;
END;
$fn$;

-- ── update: exige administrador do workspace da credencial ─────────────────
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
  IF NOT public.vault_caller_can_write(_ref) THEN
    RAISE EXCEPTION 'sem permissao para sobrescrever este segredo' USING ERRCODE = '42501';
  END IF;
  _id := substring(_ref FROM 7)::uuid;
  PERFORM vault.update_secret(_id, _plaintext, NULL, 'credential_vault');
  RETURN 'vault:' || _id::text;
END;
$fn$;

REVOKE ALL ON FUNCTION public.vault_create_credential(text, text) FROM PUBLIC, anon;
<<<<<<< HEAD

REVOKE ALL ON FUNCTION public.vault_read_credential(text) FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.vault_update_credential(text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.vault_create_credential(text, text) TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.vault_read_credential(text) TO authenticated, service_role;

=======
REVOKE ALL ON FUNCTION public.vault_read_credential(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.vault_update_credential(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vault_create_credential(text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vault_read_credential(text) TO authenticated, service_role;
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
GRANT EXECUTE ON FUNCTION public.vault_update_credential(text, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.vault_read_credential(text) IS
  'Lê um segredo do Vault. Exige ser membro do workspace dono da credencial (service_role passa direto).';
