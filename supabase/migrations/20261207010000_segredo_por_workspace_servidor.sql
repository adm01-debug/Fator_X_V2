-- INT-001 — as chaves de integração do cliente voltam a ser lidas.
--
-- A migration `20260405225419` removeu `workspace_secrets.key_value` (o valor
-- ficava em texto puro numa tabela que o navegador alcança) e deixou só
-- `encrypted_value`. O código nunca migrou:
--
--   * `llm-gateway/index.ts` fazia `select('key_value')` — o PostgREST responde
--     400 e a chave BYO do workspace (OpenAI, Anthropic, Google, OpenRouter)
--     nunca entrava na cadeia: o cliente pagava a chave da plataforma sem saber.
--   * `bitrix24-api/index.ts` e `crm-bitrix-sync/index.ts` — mesmo `select`, então
--     "Bitrix24 não conectado" mesmo depois do OAuth. O primeiro ainda lia o
--     token SEM filtrar `workspace_id`: era o token de qualquer cliente.
--   * `settingsService.rotateWorkspaceSecret` fazia UPDATE em `key_value` e
--     "girar a chave" dava erro sem dizer que a antiga seguia valendo.
--
-- Correção: o segredo não volta para o cliente. Duas funções SECURITY DEFINER:
--
--   * `workspace_secret_value(uuid, text)` — usada pelas EDGES, com o
--     `service_role`. Só o `service_role` executa; `authenticated` é recusado no
--     próprio banco, e não por convenção de código.
--   * `rotate_workspace_secret(uuid, text)` — usada pela UI. Confere que quem
--     chama é dono do workspace da linha antes de gravar, e não devolve valor.
--
-- `encrypted_value` guarda o segredo em claro hoje (é o que já acontece na
-- criação pela UI). Este patch não muda o formato de armazenamento — só o
-- caminho de leitura; mover para o Supabase Vault é outra etapa, com plano
-- próprio, porque exige recriptografar as linhas existentes.

CREATE OR REPLACE FUNCTION public.workspace_secret_value(
  p_workspace_id uuid,
  p_key_name text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public'
AS $fn$
DECLARE
  _value text;
BEGIN
  IF p_workspace_id IS NULL OR p_key_name IS NULL OR length(p_key_name) = 0 THEN
    RETURN NULL;
  END IF;

  SELECT s.encrypted_value
    INTO _value
    FROM public.workspace_secrets s
   WHERE s.workspace_id = p_workspace_id
     AND s.key_name = p_key_name
   ORDER BY s.updated_at DESC NULLS LAST
   LIMIT 1;

  RETURN NULLIF(_value, '');
END;
$fn$;

-- Só o servidor lê segredo. anon e authenticated não alcançam a função.
REVOKE ALL ON FUNCTION public.workspace_secret_value(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.workspace_secret_value(uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.rotate_workspace_secret(
  p_secret_id uuid,
  p_value text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public'
AS $fn$
DECLARE
  _workspace_id uuid;
BEGIN
  IF p_value IS NULL OR length(trim(p_value)) = 0 THEN
    RAISE EXCEPTION 'valor vazio';
  END IF;

  SELECT s.workspace_id INTO _workspace_id
    FROM public.workspace_secrets s
   WHERE s.id = p_secret_id;

  IF _workspace_id IS NULL THEN
    RAISE EXCEPTION 'segredo inexistente';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members m
     WHERE m.workspace_id = _workspace_id
       AND m.user_id = auth.uid()
       AND m.role IN ('owner', 'admin')
  ) THEN
    RAISE EXCEPTION 'sem permissao para girar este segredo'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.workspace_secrets
     SET encrypted_value = trim(p_value),
         updated_at = now(),
         version = COALESCE(version, 1) + 1
   WHERE id = p_secret_id;
END;
$fn$;

REVOKE ALL ON FUNCTION public.rotate_workspace_secret(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rotate_workspace_secret(uuid, text) TO authenticated, service_role;
