/**
 * whatsapp-outbound — envia mensagens WhatsApp/Twilio server-side.
 *
 * Int-004: move a leitura de credenciais de provedor do browser para o
 * servidor. O cliente autentica por JWT e envia apenas o destino/conteúdo;
 * a edge resolve workspace_secrets com service-role e chama o provedor.
 *
 * Seguranca:
 *  - Autorizacao obrigatoria (JWT de usuário autenticado).
 *  - O usuário só acessa secrets do workspace do qual é membro
 *    (workspace_id resolvido server-side via workspace_members).
 *  - Nenhum token de provedor sai da edge.
 */
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { z } from '../_shared/mod.ts';
import {
  handleCorsPreflight,
  getCorsHeaders,
  jsonResponse,
  errorResponse,
  authenticateRequest,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  parseBody,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { WhatsAppOutboundContracts } from '../_shared/contracts.ts';
import { fetchComDisjuntor } from '../_shared/circuitBreaker.ts';
import { workspaceSecrets } from '../_shared/workspaceSecrets.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { fetchPublic } from '../_shared/urlGuard.ts';

/** O provedor que não responde não pode segurar a edge até o limite da plataforma. */
const PROVEDOR_MS = 20_000;

// Grupo de trabalho do Zapp: `5511999999999-1234567890@g.us` (passa de 32 chars).
// As tres expressoes de destino moraram aqui ate a migracao do contrato 422; agora
// vivem em `WhatsAppOutboundContracts`. Esta fica porque o handler ainda decide
// provedor por ela (so o Evolution entrega em grupo).
const GROUP_JID_RE = /^\d[\d-]*@g\.us$/;

type OutboundBody = z.infer<typeof WhatsAppOutboundContracts.v1>;

export type WhatsAppProvider = 'twilio' | 'meta' | 'zapi' | 'evolution';

interface ProviderSecrets {
  provider: WhatsAppProvider;
  config: Record<string, string>;
}

/** Provedor fora do ar para de ser chamado por um tempo, em vez de segurar cada envio até o limite. */
const enviarPor = {
  twilio: fetchComDisjuntor('whatsapp:twilio', fetchWithTimeout),
  meta: fetchComDisjuntor('whatsapp:meta', fetchWithTimeout),
  zapi: fetchComDisjuntor('whatsapp:zapi', fetchWithTimeout),
};

async function loadActiveProviderConfig(
  supabase: SupabaseClient,
  workspaceId: string,
): Promise<ProviderSecrets> {
  // INT-001: `key_value` não existe mais. Só os NOMES saem da tabela (leitura
  // pública do workspace); os valores vêm um a um pela função do servidor.
  const { data, error } = await supabase
    .from('workspace_secrets')
    .select('key_name')
    .eq('workspace_id', workspaceId)
    .like('key_name', 'whatsapp_outbound_%');
  if (error) throw error;

  const map = await workspaceSecrets(
    supabase,
    workspaceId,
    (data ?? []).map((row: { key_name: string }) => row.key_name),
  );

  const provider = (map['whatsapp_outbound_active_provider'] ?? 'meta') as WhatsAppProvider;
  if (!['twilio', 'meta', 'zapi', 'evolution'].includes(provider)) {
    throw new Error(`Unknown active WhatsApp provider: ${provider}`);
  }

  const prefix = `whatsapp_outbound_${provider}_`;
  const config: Record<string, string> = {};
  for (const [k, v] of Object.entries(map)) {
    if (v && k.startsWith(prefix)) config[k.slice(prefix.length)] = v;
  }

  return { provider, config };
}

/** Falta credencial do provedor no workspace: o texto é nosso e pode ir para a tela. */
class ConfiguracaoIncompleta extends Error {
  constructor(readonly provider: WhatsAppProvider) {
    super(`Configuração do provedor ${provider} incompleta neste workspace`);
  }
}

function sendResult(
  ok: boolean,
  provider: WhatsAppProvider,
  message_id: string | null,
  raw_response: unknown,
  error?: string,
) {
  return { ok, provider, message_id, raw_response, error };
}

async function sendViaTwilio(config: Record<string, string>, body: OutboundBody) {
  const sid = config.account_sid;
  const token = config.auth_token;
  const from = config.from_phone;
  if (!sid || !token || !from) throw new ConfiguracaoIncompleta('twilio');

  const params = new URLSearchParams();
  params.set('From', `whatsapp:${from}`);
  params.set('To', `whatsapp:${body.to}`);
  if (body.imageUrl) params.set('MediaUrl', body.imageUrl);
  if (body.documentUrl) params.set('MediaUrl', body.documentUrl);
  params.set('Body', body.text ?? body.caption ?? '');

  const auth = btoa(`${sid}:${token}`);
  const resp = await enviarPor.twilio(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    timeoutMs: PROVEDOR_MS,
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  });
  const data = (await resp.json()) as { sid?: string; message?: string };
  if (!resp.ok) {
    return sendResult(false, 'twilio', null, data, data.message ?? `HTTP ${resp.status}`);
  }
  return sendResult(true, 'twilio', data.sid ?? null, data);
}

async function sendViaMeta(config: Record<string, string>, input: OutboundBody) {
  const phoneNumberId = config.phone_number_id;
  const accessToken = config.access_token;
  if (!phoneNumberId || !accessToken) throw new ConfiguracaoIncompleta('meta');

  let payload: Record<string, unknown>;
  if (input.templateName) {
    payload = {
      messaging_product: 'whatsapp',
      to: input.to,
      type: 'template',
      template: {
        name: input.templateName,
        language: { code: input.templateLanguage ?? 'pt_BR' },
        components:
          input.templateParams && input.templateParams.length > 0
            ? [
                {
                  type: 'body',
                  parameters: input.templateParams.map((text) => ({ type: 'text', text })),
                },
              ]
            : [],
      },
    };
  } else if (input.imageUrl) {
    payload = {
      messaging_product: 'whatsapp',
      to: input.to,
      type: 'image',
      image: { link: input.imageUrl, caption: input.caption ?? '' },
    };
  } else if (input.documentUrl) {
    payload = {
      messaging_product: 'whatsapp',
      to: input.to,
      type: 'document',
      document: {
        link: input.documentUrl,
        filename: input.documentFilename ?? 'document',
        caption: input.caption ?? '',
      },
    };
  } else {
    payload = {
      messaging_product: 'whatsapp',
      to: input.to,
      type: 'text',
      text: { body: input.text ?? '' },
    };
  }

  const resp = await enviarPor.meta(`https://graph.facebook.com/v18.0/${phoneNumberId}/messages`, {
    timeoutMs: PROVEDOR_MS,
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = (await resp.json()) as {
    messages?: Array<{ id?: string }>;
    error?: { message: string };
  };
  if (!resp.ok) {
    return sendResult(false, 'meta', null, data, data.error?.message ?? `HTTP ${resp.status}`);
  }
  return sendResult(true, 'meta', data.messages?.[0]?.id ?? null, data);
}

async function sendViaZapi(config: Record<string, string>, input: OutboundBody) {
  const instanceId = config.instance_id;
  const token = config.token;
  if (!instanceId || !token) throw new ConfiguracaoIncompleta('zapi');

  let endpoint = 'send-text';
  let body: Record<string, unknown> = { phone: input.to, message: input.text ?? '' };
  if (input.imageUrl) {
    endpoint = 'send-image';
    body = { phone: input.to, image: input.imageUrl, caption: input.caption ?? '' };
  } else if (input.documentUrl) {
    endpoint = 'send-document/pdf';
    body = {
      phone: input.to,
      document: input.documentUrl,
      fileName: input.documentFilename ?? 'doc',
    };
  }

  const resp = await enviarPor.zapi(
    `https://api.z-api.io/instances/${instanceId}/token/${token}/${endpoint}`,
    {
      timeoutMs: PROVEDOR_MS,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
  const data = (await resp.json()) as { id?: string; messageId?: string; error?: string };
  if (!resp.ok) {
    return sendResult(false, 'zapi', null, data, data.error ?? `HTTP ${resp.status}`);
  }
  return sendResult(true, 'zapi', data.messageId ?? data.id ?? null, data);
}

async function sendViaEvolution(config: Record<string, string>, input: OutboundBody) {
  const baseUrl = config.base_url;
  const instance = config.instance;
  const apikey = config.apikey;
  if (!baseUrl || !instance || !apikey) throw new ConfiguracaoIncompleta('evolution');

  let endpoint = `/message/sendText/${instance}`;
  let body: Record<string, unknown> = { number: input.to, text: input.text ?? '' };
  if (input.imageUrl) {
    endpoint = `/message/sendMedia/${instance}`;
    body = {
      number: input.to,
      mediatype: 'image',
      media: input.imageUrl,
      caption: input.caption ?? '',
    };
  } else if (input.documentUrl) {
    endpoint = `/message/sendMedia/${instance}`;
    body = {
      number: input.to,
      mediatype: 'document',
      media: input.documentUrl,
      fileName: input.documentFilename ?? 'doc',
    };
  }

  const url = `${baseUrl.replace(/\/$/, '')}${endpoint}`;
  // `base_url` é digitada no workspace: só destino público, senão a edge chamaria a rede interna.
  const resp = await fetchPublic(url, {
    timeoutMs: PROVEDOR_MS,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: apikey },
      body: JSON.stringify(body),
      redirect: 'error',
    },
  });
  const data = (await resp.json()) as { key?: { id?: string }; error?: string };
  if (!resp.ok) {
    return sendResult(false, 'evolution', null, data, data.error ?? `HTTP ${resp.status}`);
  }
  return sendResult(true, 'evolution', data.key?.id ?? null, data);
}

Deno.serve(handlerComTelemetria('whatsapp-outbound', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  const corsHeaders = getCorsHeaders(req);
  const identifier = getRateLimitIdentifier(req);
  const rate = await checkRateLimit(identifier, RATE_LIMITS.light);
  if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);
  if (req.method !== 'POST') return jsonResponse(req, { error: 'method_not_allowed' }, 405);

  const auth = await authenticateRequest(req, { requireWorkspace: true });
  if (auth.error) return auth.error;
  if (!auth.workspaceId) return jsonResponse(req, { error: 'workspace_required' }, 403);

  // Antes devolvia 400 `{ error: 'Payload inválido', details: fieldErrors }`; agora o
  // 422 canônico `{ error, code, message, fields[] }`.
  const { data: parsed, error: validationError } = await parseBody(
    req,
    WhatsAppOutboundContracts,
    { defaultVersion: 'v1' },
  );
  if (validationError) return validationError;

  try {
    const supabase = createClient(
      requireEnv('SUPABASE_URL'),
      requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false } },
    );
    const providerSecrets = await loadActiveProviderConfig(
      supabase,
      auth.workspaceId,
    );

    // Grupos de trabalho so existem no Zapp Web V2 (Evolution); os outros
    // provedores nao entregam em JID de grupo e devolveriam erro opaco.
    if (GROUP_JID_RE.test(parsed!.to) && providerSecrets.provider !== 'evolution') {
      return jsonResponse(
        req,
        {
          error: 'grupo_requer_zapp',
          message: 'Grupo de trabalho so e entregue pelo Zapp Web V2 (provider Evolution).',
        },
        400,
      );
    }

    // Template aprovado so e entregue pelo Meta. Nos demais provedores o
    // templateName era aceito e ignorado, e o contato recebia mensagem vazia.
    if (parsed!.templateName && providerSecrets.provider !== 'meta') {
      return jsonResponse(
        req,
        {
          error: 'template_requer_meta',
          message: 'Template aprovado so e entregue pelo provedor Meta.',
        },
        400,
      );
    }

    let result;
    switch (providerSecrets.provider) {
      case 'twilio':
        result = await sendViaTwilio(providerSecrets.config, parsed!);
        break;
      case 'meta':
        result = await sendViaMeta(providerSecrets.config, parsed!);
        break;
      case 'zapi':
        result = await sendViaZapi(providerSecrets.config, parsed!);
        break;
      case 'evolution':
        result = await sendViaEvolution(providerSecrets.config, parsed!);
        break;
      default:
        throw new Error(`Unsupported provider: ${providerSecrets.provider}`);
    }
    // Recusa do provedor é resultado do envio (`ok: false` com provedor e motivo), não falha da
    // edge: em status não-2xx o supabase-js joga o corpo fora e a tela só via um erro genérico.
    return jsonResponse(req, result, 200);
  } catch (err) {
    if (err instanceof ConfiguracaoIncompleta) {
      return jsonResponse(req, sendResult(false, err.provider, null, null, err.message), 200);
    }
    // A mensagem do erro do provedor carrega URL, token e stack. `errorResponse`
    // com 5xx troca por texto generico e deixa o detalhe somente no log.
    const msg = err instanceof Error ? err.message : String(err);
    return errorResponse(req, msg, 502);
  }
}));
