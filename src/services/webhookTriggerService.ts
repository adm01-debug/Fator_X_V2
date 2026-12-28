/**
 * Nexus Agents Studio — Webhook Trigger System
 *
 * Manages webhook endpoints that trigger workflows/agents when
 * external events arrive. Supports signature verification, payload
 * transformation, and event routing.
 *
 * Inspired by: n8n Webhook Triggers, Activepieces Webhooks,
 * Temporal Signals, Windmill Webhook Triggers.
 *
 * Gap 2/10 — automation topic analysis
 */

import { fromTable, rpcCall } from '@/lib/supabaseExtended';
import { logger } from '@/lib/logger';

export type {
  WebhookMethod,
  WebhookStatus,
  WebhookAuthType,
  WebhookEndpoint,
  WebhookEvent,
  CreateWebhookInput,
  WebhookTestResult,
} from './types/webhookTriggerTypes';
import type {
  WebhookMethod,
  WebhookStatus,
  WebhookEndpoint,
  WebhookEvent,
  CreateWebhookInput,
  WebhookTestResult,
} from './types/webhookTriggerTypes';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { asJson } from '@/lib/supabaseExtended';
import { carimboDoInquilino } from '@/lib/inquilino';
import { carimboDoPai } from '@/lib/carimboDoPai';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

/**
 * Etapa 069 do `docs/qa/04-PLANO.md`.
 *
 * As duas funções abaixo usavam `Math.random()`. O gerador do V8 (xorshift128+) tem
 * estado recuperável a partir de algumas saídas, e os caracteres saem em sequência do
 * mesmo estado — quem observar um valor deriva os seguintes. Isso vale para **os dois**:
 *
 * - o **segredo** (`whsec_…`) é o que autentica o webhook por HMAC: adivinhá-lo é
 *   assinar requisição em nome de quem chama;
 * - o **path** é o endereço público do webhook, e quem o descobre consegue entregar
 *   payload no endpoint do cliente.
 *
 * Trocado por `crypto.getRandomValues` (CSPRNG, disponível em todo navegador que a
 * aplicação suporta), com rejeição de módulo para não enviesar a distribuição: o resto
 * de 256 dividido pelo tamanho do alfabeto não é zero, então usar `byte % len` daria
 * peso maior aos primeiros caracteres.
 */
function randomFromAlphabet(length: number, alphabet: string): string {
  const max = Math.floor(256 / alphabet.length) * alphabet.length;
  const out: string[] = [];
  const buffer = new Uint8Array(length * 2);
  while (out.length < length) {
    crypto.getRandomValues(buffer);
    for (const byte of buffer) {
      if (out.length === length) break;
      if (byte < max) out.push(alphabet[byte % alphabet.length]);
    }
  }
  return out.join('');
}

function generateWebhookPath(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const segments = [8, 4, 4].map((len) => randomFromAlphabet(len, chars));
  return `/webhooks/${segments.join('-')}`;
}

function generateWebhookSecret(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return 'whsec_' + randomFromAlphabet(32, chars);
}

export const __testing = { randomFromAlphabet, generateWebhookPath, generateWebhookSecret };

export async function verifyHmacSignature(
  payload: string,
  signature: string,
  secret: string,
): Promise<boolean> {
  try {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
    const computed = Array.from(new Uint8Array(sig))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return computed === signature.replace('sha256=', '');
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/*  Transform Engine (safe eval-free)                                  */
/* ------------------------------------------------------------------ */

export function applyTransform(
  payload: Record<string, unknown>,
  script: string,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const lines = script.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#'));

  for (const line of lines) {
    const match = line.match(/^\s*(\w+)\s*=\s*(.+)\s*$/);
    if (!match) continue;

    const [, targetField, sourcePath] = match;
    const pathParts = sourcePath.trim().split('.');
    let value: unknown = payload;

    for (const part of pathParts) {
      if (value && typeof value === 'object' && part in (value as Record<string, unknown>)) {
        value = (value as Record<string, unknown>)[part];
      } else {
        value = undefined;
        break;
      }
    }

    result[targetField] = value;
  }

  return Object.keys(result).length > 0 ? result : payload;
}

/* ------------------------------------------------------------------ */
/*  CRUD Operations                                                    */
/* ------------------------------------------------------------------ */

/**
 * Etapa 067: `secret` e gerado pelo DEFAULT da coluna no servidor e nao tem grant de leitura para o
 * cliente — por isso o insert nao pede RETURNING; devolve o id e o chamador recarrega pela view.
 */
export async function createWebhook(input: CreateWebhookInput): Promise<WebhookEndpoint> {
  const carimbo = await carimboDoInquilino();

  const record = {
    ...carimbo,
    name: input.name,
    description: input.description ?? '',
    path: generateWebhookPath(),
    methods: input.methods ?? ['POST'],
    auth_type: input.auth_type ?? 'hmac_sha256',
    auth_config: input.auth_config ?? {},
    status: 'active' as WebhookStatus,
    target_type: input.target_type,
    target_id: input.target_id,
    target_config: input.target_config ?? {},
    transform_script: input.transform_script ?? null,
    rate_limit_per_minute: input.rate_limit_per_minute ?? 60,
    request_count: 0,
    ip_whitelist: input.ip_whitelist ?? [],
    headers_filter: input.headers_filter ?? {},
    created_by: carimbo.user_id,
  };

  const { data, error } = await supabaseExternal
    .from('webhook_endpoints')
    .insert(asJson(record))
    .select('id')
    .single();
  if (error) throw error;
  return (await getWebhook((data as { id: string }).id)) as WebhookEndpoint;
}

/**
 * Etapa 067: a coluna `secret` nao tem mais grant de SELECT para `authenticated`, entao ler a tabela
 * com `select('*')` falha. Leitura pela view `webhook_endpoints_public`, que ja exclui o segredo;
 * escrita continua na tabela.
 */
export async function listWebhooks(status?: WebhookStatus): Promise<WebhookEndpoint[]> {
  let query = fromTable('webhook_endpoints_public')
    .select('*')
    .order('created_at', { ascending: false });

  if (status) {
    query = query.eq('status', status);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as WebhookEndpoint[];
}

export async function getWebhook(id: string): Promise<WebhookEndpoint | null> {
  const { data, error } = await fromTable('webhook_endpoints_public')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data as WebhookEndpoint | null;
}

export async function updateWebhook(
  id: string,
  updates: Partial<CreateWebhookInput> & { status?: WebhookStatus },
): Promise<WebhookEndpoint> {
  const { data, error } = await supabaseExternal
    .from('webhook_endpoints')
    .update(asJson({ ...updates, updated_at: new Date().toISOString() }))
    .eq('id', id)
    .select('id')
    .single();
  if (error) throw error;
  return (await getWebhook((data as { id: string }).id)) as WebhookEndpoint;
}

export async function revokeWebhook(id: string): Promise<WebhookEndpoint> {
  return updateWebhook(id, { status: 'revoked' });
}

/**
 * Etapa 067: o cliente gravava o valor do segredo e o recebia de volta. Agora quem gera e rotaciona e o
 * servidor (o `webhook_rotate_secret` so devolve o valor para quem e admin do workspace), e o grant de
 * SELECT/UPDATE da coluna `secret` fica revogado para `authenticated`.
 */
export async function regenerateSecret(id: string): Promise<{ rotated: true; secret: string }> {
  const { data, error } = await rpcCall('webhook_rotate_secret', { p_webhook_id: id });
  if (error) throw error;
  if (typeof data !== 'string' || !data) throw new Error('O servidor não devolveu o novo segredo');
  // O valor volta uma única vez, para configurar quem envia; não é guardado no cliente.
  return { rotated: true, secret: data };
}

export async function deleteWebhook(id: string): Promise<void> {
  const { error } = await supabaseExternal.from('webhook_endpoints').delete().eq('id', id);
  if (error) throw error;
}

/* ------------------------------------------------------------------ */
/*  Event Logging                                                      */
/* ------------------------------------------------------------------ */

export async function logWebhookEvent(
  webhookId: string,
  event: Omit<WebhookEvent, 'id' | 'webhook_id' | 'created_at'>,
): Promise<WebhookEvent> {
  // `webhook_events` não tem `user_id`: só o workspace do webhook.
  const { workspace_id } = await carimboDoPai('webhook_endpoints', webhookId);
  const { data, error } = await supabaseExternal
    .from('webhook_events')
    .insert(asJson({ ...event, workspace_id, webhook_id: webhookId }))
    .select()
    .single();
  if (error) throw error;

  await rpcCall('increment_webhook_counter', { webhook_uuid: webhookId });

  return data as WebhookEvent;
}

export async function getWebhookEvents(
  webhookId: string,
  limit: number = 100,
): Promise<WebhookEvent[]> {
  const { data, error } = await supabaseExternal
    .from('webhook_events')
    .select('*')
    .eq('webhook_id', webhookId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as WebhookEvent[];
}

/* ------------------------------------------------------------------ */
/*  Testing & Simulation                                               */
/* ------------------------------------------------------------------ */

export async function testWebhook(
  id: string,
  testPayload: Record<string, unknown>,
): Promise<WebhookTestResult> {
  const startTime = Date.now();
  const errors: string[] = [];
  const webhook = await getWebhook(id);

  if (!webhook) {
    return {
      success: false,
      status_code: 404,
      response_time_ms: Date.now() - startTime,
      payload_valid: false,
      auth_valid: false,
      transform_result: null,
      errors: ['Webhook not found'],
    };
  }

  const payloadValid = testPayload !== null && typeof testPayload === 'object';
  if (!payloadValid) errors.push('Invalid payload format');

  let transformResult: Record<string, unknown> | null = null;
  if (webhook.transform_script && payloadValid) {
    try {
      transformResult = applyTransform(testPayload, webhook.transform_script);
    } catch (e) {
      errors.push(`Transform error: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return {
    success: errors.length === 0,
    status_code: errors.length === 0 ? 200 : 400,
    response_time_ms: Date.now() - startTime,
    payload_valid: payloadValid,
    auth_valid: true,
    transform_result: transformResult,
    errors,
  };
}

/* ------------------------------------------------------------------ */
/*  Prebuilt Webhook Templates (for Promo Brindes use cases)           */
/* ------------------------------------------------------------------ */

export const WEBHOOK_TEMPLATES: Record<
  string,
  Omit<CreateWebhookInput, 'target_type' | 'target_id'>
> = {
  crm_event: {
    name: 'CRM nativo — Evento',
    description: 'Recebe eventos do CRM nativo (negócio criado/atualizado/mudou de estágio, contato e empresa)',
    methods: ['POST'],
    auth_type: 'hmac_sha256',
    transform_script:
      'deal_id = data.entity_id\ntitle = data.payload.title\nstage = data.payload.stage_id\namount = data.payload.amount\nevent_type = data.event_type',
  },
  bitrix24_deal: {
    name: 'Bitrix24 — Novo Deal',
    description: 'Recebe notificações quando um deal é criado/atualizado no Bitrix24',
    methods: ['POST'],
    auth_type: 'hmac_sha256',
    transform_script:
      'deal_id = data.FIELDS.ID\ntitle = data.FIELDS.TITLE\nstage = data.FIELDS.STAGE_ID\namount = data.FIELDS.OPPORTUNITY',
  },
  whatsapp_message: {
    name: 'WhatsApp — Mensagem Recebida',
    description: 'Recebe mensagens do WhatsApp via API Evolution/Z-API',
    methods: ['POST'],
    auth_type: 'bearer',
    transform_script:
      'phone = data.from\nmessage = data.body\ntimestamp = data.timestamp\nmedia_url = data.mediaUrl',
  },
  stripe_payment: {
    name: 'Stripe — Pagamento',
    description: 'Recebe eventos de pagamento do Stripe',
    methods: ['POST'],
    auth_type: 'hmac_sha256',
    transform_script:
      'event_type = type\npayment_id = data.object.id\namount = data.object.amount\nstatus = data.object.status',
  },
  email_inbound: {
    name: 'Email — Entrada',
    description: 'Recebe emails parseados (SendGrid Inbound Parse, Mailgun)',
    methods: ['POST'],
    auth_type: 'api_key',
    transform_script:
      'from_email = from\nsubject = subject\nbody = text\nattachments = attachments',
  },
  form_submission: {
    name: 'Formulário — Submissão',
    description: 'Recebe submissões de formulários web (Typeform, Google Forms)',
    methods: ['POST'],
    auth_type: 'none',
    transform_script:
      'form_id = form_response.form_id\nanswers = form_response.answers\nsubmitted_at = form_response.submitted_at',
  },
  delivery_tracking: {
    name: 'Logística — Rastreamento',
    description: 'Recebe atualizações de rastreamento de entregas',
    methods: ['POST'],
    auth_type: 'api_key',
    transform_script:
      'tracking_code = tracking.code\nstatus = tracking.status\nlocation = tracking.location\nestimated_delivery = tracking.estimated_delivery',
  },
};

// ============================================================================
// EDGE FUNCTION INVOKERS — wires the webhook-receiver Edge Function to the UI
// ============================================================================

export interface WebhookReceiverInvokeInput {
  /** Webhook path registered in the webhook_endpoints table */
  path: string;
  /** Optional payload to deliver as the request body */
  payload?: Record<string, unknown>;
  /** Optional HTTP method to simulate (defaults to POST) */
  method?: WebhookMethod;
}

export interface WebhookReceiverInvokeResult {
  status: number;
  message?: string;
  data?: unknown;
}

/** O que cada recusa da edge `webhook-receiver` significa para quem está testando. */
const MOTIVO_DA_RECUSA: Record<number, string> = {
  401: 'sua sessão não foi aceita; entre de novo',
  403: 'só um administrador do workspace deste webhook pode testá-lo',
  404: 'webhook não encontrado ou inativo',
  405: 'o webhook não aceita este método',
  422: 'o payload está fora do contrato (o campo "event_type" é obrigatório)',
};

/**
 * Triggers the `webhook-receiver` Edge Function for testing/simulation.
 * Useful for "test now" buttons in the WebhookManagerPanel — invokes the
 * receiver as if an external client had POSTed to the webhook URL.
 */
export async function triggerWebhookViaEF(
  input: WebhookReceiverInvokeInput,
): Promise<WebhookReceiverInvokeResult> {
  // A edge resolve o webhook pelo parâmetro `path` da URL, como faz um cliente externo.
  const { data, error, response } = await supabaseExternal.functions.invoke(
    // `teste=1`: a edge confere o administrador logado em vez do segredo, que não sai do servidor.
    `webhook-receiver?path=${encodeURIComponent(input.path)}&teste=1`,
    {
      body: input.payload ?? { event_type: 'manual_trigger', payload: { test: true } },
      method: 'POST',
    },
  );

  if (error) {
    const status = response?.status;
    logger.error('webhook-receiver invoke failed', {
      path: input.path,
      status,
      error: error.message,
    });
    const motivo = status === undefined ? undefined : MOTIVO_DA_RECUSA[status];
    throw new Error(motivo ? `Status ${status}: ${motivo}.` : error.message);
  }

  return {
    status: response?.status ?? 200,
    message: 'Webhook receiver dispatched',
    data,
  };
}
