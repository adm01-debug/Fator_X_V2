import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  authenticateRequest,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  parseBody,
  z,
} from '../_shared/mod.ts';
import { withRetry } from '../_shared/retry.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

const BitrixAPIInput = z.object({
  method: z.string().min(1).max(200),
  params: z.record(z.string(), z.unknown()).optional().default({}),
});

// Int-001 do `docs/pendencias/_ordem.md`: a coluna `key_value` foi removida por
// `20260405225419`, então este `select` voltava 400 e o token nunca era lido —
// toda chamada caía em "Bitrix24 não conectado". Além disso o filtro não tinha
// `workspace_id`: com mais de um cliente conectado, o token de um podia ser usado
// no CRM de outro. O valor agora vem de `workspace_secret_value()`, que só o
// `service_role` executa; qualquer outro papel recebe erro e cai no mesmo aviso.
async function getValidToken(supabase: ReturnType<typeof createClient>, workspaceId: string) {
  const read = async (keyName: string) => {
    const { data, error } = await supabase.rpc('workspace_secret_value', {
      p_workspace_id: workspaceId,
      p_key_name: keyName,
    });
    if (error) throw new Error(`Falha ao ler ${keyName}: ${error.message}`);
    return typeof data === 'string' && data.length > 0 ? data : null;
  };

  const accessToken = await read('bitrix24_access_token');
  if (!accessToken) throw new Error('Bitrix24 não conectado');
  return accessToken;
}

serve(
  handlerComTelemetria('bitrix24-api', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    try {
      const auth = await authenticateRequest(req);
      if (auth.error) return auth.error;
      const { user, supabase, workspaceId } = auth;
      if (!workspaceId) return errorResponse(req, 'Workspace não identificado', 400);

      const identifier = getRateLimitIdentifier(req, user.id);
      const rateCheck = checkRateLimit(identifier, RATE_LIMITS.standard);
      if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

      const parsed = await parseBody(req, BitrixAPIInput);
      if (parsed.error) return parsed.error;
      const { method, params } = parsed.data;

      const token = await getValidToken(supabase as ReturnType<typeof createClient>, workspaceId);
      const domain = Deno.env.get('BITRIX24_DOMAIN');
      if (!domain) return errorResponse(req, 'BITRIX24_DOMAIN not configured', 503);

      const resp = await withRetry(
        () =>
          fetch(`https://${domain}/rest/${method}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify(params),
          }),
        { attempts: 3, baseMs: 300, capMs: 3000 },
      );

      const result = await resp.json();
      return jsonResponse(req, result);
    } catch (error) {
      console.error('bitrix24-api error:', error);
      return errorResponse(req, 'Internal server error', 500);
    }
  }),
);
