-- Etapa 067 (INT-01): o segredo HMAC de webhook_endpoints deixa de ser legivel por membro comum do
-- workspace.
--
-- Estado medido em producao (Management API, 03/12):
--   * a policy global "webhooks_all" (auth.uid() IS NOT NULL) JA NAO EXISTE; as policies vigentes sao
--     as member_* workspace-scoped de 20261121120000;
--   * a exposicao que sobra e de GRANT: anon e authenticated tem SELECT/UPDATE column-level na coluna
--     secret, e a policy de SELECT libera a linha a todo membro do workspace.
--
-- O que resta corrigir e tirar a coluna do grant de quem nao e dono do webhook nem admin do workspace.
-- Para isso o RLS por coluna nao basta (o policy filtra LINHA, nao COLUNA); a protecao e o privilegio
-- de coluna + uma view que reexpõe a tabela SEM o segredo para os clientes da aplicacao.
--
-- Nao afeta a ingestao: a edge webhook-receiver le com service_role, que ignora RLS e mantem o grant.

-- Mecanica (validada em producao dentro de transacao com ROLLBACK): o GRANT de tabela e MAIOR que o de
-- coluna. Enquanto anon/authenticated tiverem SELECT na TABELA, revogar a coluna secret nao tem efeito.
-- O caminho que funciona: derrubar o grant de tabela e re-conceder coluna por coluna, menos secret.
REVOKE ALL ON public.webhook_endpoints FROM anon;
REVOKE ALL ON public.webhook_endpoints FROM authenticated;

GRANT SELECT (id, name, description, path, methods, auth_type, auth_config, status, target_type,
              target_id, target_config, transform_script, rate_limit_per_minute, request_count,
              last_triggered_at, ip_whitelist, headers_filter, created_by, workspace_id, user_id,
              created_at, updated_at, is_public)
  ON public.webhook_endpoints TO authenticated;
GRANT INSERT (name, description, path, secret, methods, auth_type, auth_config, status, target_type,
              target_id, target_config, transform_script, rate_limit_per_minute, ip_whitelist,
              headers_filter, created_by, workspace_id, user_id)
  ON public.webhook_endpoints TO authenticated;
GRANT UPDATE (name, description, path, methods, auth_type, auth_config, status, target_type,
              target_id, target_config, transform_script, rate_limit_per_minute, ip_whitelist,
              headers_filter, workspace_id, user_id, updated_at, is_public)
  ON public.webhook_endpoints TO authenticated;
GRANT DELETE ON public.webhook_endpoints TO authenticated;

-- anon nao escreve em webhook_endpoints; so a view (abaixo) e publica.
GRANT SELECT (id) ON public.webhook_endpoints TO anon;

-- A tela (src/services/webhookTriggerService.ts) le desta view; o segredo nao esta exposto nela.
CREATE OR REPLACE VIEW public.webhook_endpoints_public
WITH (security_invoker = true) AS
SELECT id, name, description, path, methods, auth_type, auth_config, status, target_type, target_id,
       target_config, transform_script, rate_limit_per_minute, request_count, last_triggered_at,
       ip_whitelist, headers_filter, created_by, workspace_id, user_id, created_at, updated_at, is_public
FROM public.webhook_endpoints;

GRANT SELECT ON public.webhook_endpoints_public TO authenticated;

-- O webhook nasce com segredo gerado no servidor, e nao com um valor escolhido pelo cliente.
ALTER TABLE public.webhook_endpoints
  ALTER COLUMN secret SET DEFAULT encode(gen_random_bytes(32), 'hex');

-- Rotacao do segredo no servidor: so admin do workspace do webhook, e o valor volta UMA vez para ele
-- (SECURITY DEFINER contorna o grant revogado sem abri-lo para o resto do cliente).
CREATE OR REPLACE FUNCTION public.webhook_rotate_secret(p_webhook_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_workspace UUID;
  v_secret TEXT;
BEGIN
  SELECT workspace_id INTO v_workspace FROM public.webhook_endpoints WHERE id = p_webhook_id;

  IF v_workspace IS NULL THEN
    RAISE EXCEPTION 'webhook % nao encontrado', p_webhook_id USING ERRCODE = 'P0002';
  END IF;

  IF NOT (
    public.is_workspace_admin(auth.uid(), v_workspace)
    OR EXISTS (SELECT 1 FROM public.webhook_endpoints WHERE id = p_webhook_id AND user_id = auth.uid())
  ) THEN
    RAISE EXCEPTION 'sem permissao para rotacionar o segredo deste webhook' USING ERRCODE = '42501';
  END IF;

  v_secret := encode(gen_random_bytes(32), 'hex');

  UPDATE public.webhook_endpoints
     SET secret = v_secret, updated_at = now()
   WHERE id = p_webhook_id;

  RETURN v_secret;
END;
$$;

REVOKE ALL ON FUNCTION public.webhook_rotate_secret(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.webhook_rotate_secret(UUID) TO authenticated;

COMMENT ON VIEW public.webhook_endpoints_public IS
  'Etapa 067: webhook_endpoints sem a coluna secret. Use esta view no cliente.';
