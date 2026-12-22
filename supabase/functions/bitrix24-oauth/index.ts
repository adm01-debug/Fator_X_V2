import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  getCorsHeaders,
  getRateLimitIdentifier,
  checkRateLimit,
  RATE_LIMITS,
  createRateLimitResponse,
} from '../_shared/mod.ts';
import { z } from '../_shared/mod.ts';
import { authenticateRequest } from '../_shared/auth.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

const OAuthActionSchema = z.enum(['authorize', 'callback', 'status']);
const OAuthQuerySchema = z.object({
  action: OAuthActionSchema.optional(),
  code: z.string().min(1).max(2048).optional(),
  state: z.string().max(2048).optional(),
});

// ═══ Etapa 020: `state` assinado (HMAC) e com validade ═══
// Antes o `state` era base64 puro: qualquer pessoa montava `{"workspace_id": "<alvo>"}`
// e o `callback` gravava o token no workspace dela. Agora o conteúdo é assinado com a
// chave do servidor e expira, então o callback só aceita state que ESTA função emitiu.
const STATE_TTL_MS = 10 * 60 * 1000;

interface OAuthState {
  workspace_id: string;
  user_id: string | null;
  exp: number;
  nonce: string;
}

function stateSecret(serviceKey: string): string {
  // Chave própria se existir; senão o segredo do servidor (nunca vai ao cliente).
  return Deno.env.get('BITRIX24_STATE_SECRET') ?? serviceKey;
}

function b64urlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function signState(payload: OAuthState, serviceKey: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(stateSecret(serviceKey)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const body = new TextEncoder().encode(JSON.stringify(payload));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, body));
  return `${b64urlEncode(body)}.${b64urlEncode(sig)}`;
}

async function verifyState(
  token: string | undefined,
  serviceKey: string,
): Promise<OAuthState | null> {
  if (!token) return null;
  const [bodyPart, sigPart] = token.split('.');
  if (!bodyPart || !sigPart) return null;
  try {
    const bodyBytes = b64urlDecode(bodyPart);
    // Os `slice()` devolvem Uint8Array<ArrayBuffer> (e nao ArrayBufferLike), que e o
    // BufferSource exigido pelo crypto.subtle; sem isso o TS recusa o mesmo valor
    // que o Deno aceita em runtime.
    const givenSig = b64urlDecode(sigPart).slice();
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(stateSecret(serviceKey)),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const valid = await crypto.subtle.verify('HMAC', key, givenSig, bodyBytes.slice());
    if (!valid) return null;
    const parsed = JSON.parse(new TextDecoder().decode(bodyBytes)) as OAuthState;
    if (!parsed?.workspace_id || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

serve(handlerComTelemetria('bitrix24-oauth', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  const identifier = getRateLimitIdentifier(req);
  const rateCheck = checkRateLimit(identifier, RATE_LIMITS.standard);
  if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !supabaseServiceKey) {
      return errorResponse(req, 'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY', 500);
    }
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const url = new URL(req.url);
    const queryParsed = OAuthQuerySchema.safeParse({
      action: url.searchParams.get('action') ?? undefined,
      code: url.searchParams.get('code') ?? undefined,
      state: url.searchParams.get('state') ?? undefined,
    });
    if (!queryParsed.success) return errorResponse(req, 'Parâmetros inválidos', 400);
    const action = queryParsed.data.action ?? 'authorize';
    const clientId = Deno.env.get('BITRIX24_CLIENT_ID');
    const clientSecret = Deno.env.get('BITRIX24_CLIENT_SECRET');
    const bitrixDomain = Deno.env.get('BITRIX24_DOMAIN');

    if (action === 'authorize') {
      if (!clientId || !bitrixDomain) {
        return errorResponse(req, 'Bitrix24 nao configurado', 400);
      }
      // O callback roda sem JWT do usuario (e um redirect do navegador), entao
      // o workspace precisa viajar no `state`. Antes o state era ignorado e o
      // callback gravava workspace_id NULO -- o crm-bitrix-sync, que filtra por
      // workspace_id, nunca encontrava o token e a integracao nunca conectava.
      const auth = await authenticateRequest(req, { requireWorkspace: true });
      if (auth.error) return auth.error;
      if (!auth.workspaceId) return errorResponse(req, 'Workspace nao identificado', 400);
      // Etapa 020: `state` assinado (HMAC-SHA256) e expirável — o callback só aceita
      // state emitido aqui, o que impede apontar a conexão para outro workspace.
      const state = await signState(
        {
          workspace_id: auth.workspaceId,
          user_id: auth.user.id,
          exp: Date.now() + STATE_TTL_MS,
          nonce: crypto.randomUUID(),
        },
        supabaseServiceKey,
      );
      const redirectUri = `${supabaseUrl}/functions/v1/bitrix24-oauth?action=callback`;
      const authUrl = `https://${bitrixDomain}/oauth/authorize/?client_id=${clientId}&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}`;
      return jsonResponse(req, { auth_url: authUrl });
    }

    if (action === 'callback') {
      if (!bitrixDomain || !clientId || !clientSecret) {
        return errorResponse(req, 'Bitrix24 não configurado', 500);
      }
      const code = url.searchParams.get('code');
      if (!code) return errorResponse(req, 'Missing authorization code', 400);

      // Etapa 020: o state é validado ANTES de trocar o código pelo token. Antes a troca
      // acontecia primeiro e só depois o state (base64 forjável) era lido para decidir em
      // qual workspace gravar — trocar antes de autorizar já consumia o `code`.
      const stateData = await verifyState(queryParsed.data.state, supabaseServiceKey);
      if (!stateData) {
        return errorResponse(
          req,
          'state invalido ou expirado: reconecte pelo painel de integracoes',
          400,
        );
      }

      const redirectUri = `${supabaseUrl}/functions/v1/bitrix24-oauth?action=callback`;
      const tokenResp = await fetch(`https://${bitrixDomain}/oauth/token/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: redirectUri,
        }),
      });

      if (!tokenResp.ok) return errorResponse(req, 'Token exchange failed', 502);
      const tokens = await tokenResp.json();

      // INT-001: o valor mora em `encrypted_value` (a coluna `key_value` foi
      // removida e o OAuth gravava nela — o token nunca era salvo, e a conexão
      // "concluída" voltava como "Bitrix24 não conectado" na primeira chamada).
      const tokenRows = [
        {
          key_name: 'bitrix24_access_token',
          encrypted_value: (tokens as Record<string, string>).access_token,
        },
        {
          key_name: 'bitrix24_refresh_token',
          encrypted_value: (tokens as Record<string, string>).refresh_token,
        },
      ].map((row) => ({
        ...row,
        key_value: '',
        workspace_id: stateData.workspace_id,
        user_id: stateData.user_id ?? null,
      }));

      for (const row of tokenRows) {
        if (!row.encrypted_value) continue;
        const { error: upErr } = await supabase
          .from('workspace_secrets')
          .upsert(row, { onConflict: 'workspace_id,key_name' });
        if (upErr) {
          await supabase
            .from('workspace_secrets')
            .delete()
            .eq('workspace_id', stateData.workspace_id)
            .eq('key_name', row.key_name);
          const { error: insErr } = await supabase.from('workspace_secrets').insert(row);
          if (insErr) {
            console.error('bitrix24-oauth insert failed', row.key_name, insErr.message);
            return errorResponse(req, 'Falha ao salvar as credenciais do Bitrix24', 500);
          }
        }
      }

      const cors = getCorsHeaders(req);
      return new Response(
        '<html><body><h2>Bitrix24 conectado com sucesso!</h2><script>window.close()</script></body></html>',
        {
          headers: { ...cors, 'Content-Type': 'text/html' },
        },
      );
    }

    if (action === 'status') {
      // Antes o status olhava qualquer workspace e dizia 'conectado' se
      // existissem 2 linhas em qualquer lugar. Agora exige sessao + workspace.
      const auth = await authenticateRequest(req, { requireWorkspace: true });
      if (auth.error) return auth.error;
      const { data } = await supabase
        .from('workspace_secrets')
        .select('key_name')
        .eq('workspace_id', auth.workspaceId)
        .in('key_name', ['bitrix24_access_token', 'bitrix24_refresh_token']);
      return jsonResponse(req, { connected: (data?.length || 0) >= 2, domain: bitrixDomain });
    }

    return errorResponse(req, 'Unknown action', 400);
  } catch (error) {
    console.error('bitrix24-oauth error:', error);
    return errorResponse(req, 'Internal server error', 500);
  }
}));
