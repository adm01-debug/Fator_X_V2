/**
 * ════════════════════════════════════════════════════════════════════
 * WhatsApp Webhook Receiver — Nexus Agents Studio (next-frontier sprint #2)
 * ════════════════════════════════════════════════════════════════════
 *
 * Receives inbound WhatsApp messages from any of the 4 supported
 * providers, normalizes them into a common shape, validates HMAC,
 * routes to the right agent via agent_routing_config, and logs an
 * audit row in whatsapp_webhook_events.
 *
 * verify_jwt: false (providers cannot send JWT)
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  handleCorsPreflight,
  getCorsHeaders,
  createAdminClient,
  jsonResponse,
  errorResponse,
  parseBody,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  constantTimeEqual,
} from '../_shared/mod.ts';
import { WhatsAppWebhookContracts } from '../_shared/contracts.ts';
import { verifyHmac } from '../_shared/webhookSignature.ts';
import { workspaceSecret } from '../_shared/workspaceSecrets.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

// Replay protection window: reject signed events with a provider timestamp
// older than 5 minutes (mitigates captured-body replay attacks).
const REPLAY_WINDOW_MS = 5 * 60 * 1000;

/** Extracts a unix-ms timestamp from provider-specific hints, if available. */
function extractProviderTimestampMs(
  provider: Provider,
  headers: Headers,
  parsed: Record<string, unknown>,
): number | null {
  // Generic override header (used by internal replays / tests)
  const generic = headers.get('x-webhook-timestamp');
  if (generic) {
    const n = Number(generic);
    if (Number.isFinite(n)) return n > 1e12 ? n : n * 1000;
  }
  if (provider === 'meta') {
    const entry = (parsed.entry as Array<Record<string, unknown>> | undefined)?.[0];
    const t = entry?.time;
    if (typeof t === 'number' && Number.isFinite(t)) return t > 1e12 ? t : t * 1000;
  }
  if (provider === 'zapi') {
    const t = parsed.momment ?? parsed.timestamp;
    if (typeof t === 'number' && Number.isFinite(t)) return t > 1e12 ? t : t * 1000;
  }
  if (provider === 'evolution') {
    const data = parsed.data as Record<string, unknown> | undefined;
    const t = data?.messageTimestamp;
    if (typeof t === 'number' && Number.isFinite(t)) return t > 1e12 ? t : t * 1000;
  }
  return null;
}

/** Check whether we already persisted this (provider, message_id) pair. */
async function isReplay(
  client: SupabaseClient,
  provider: Provider,
  messageId: string | null,
): Promise<boolean> {
  if (!messageId) return false;
  const { data } = await client
    .from('whatsapp_webhook_events')
    .select('id')
    .eq('provider', provider)
    .eq('message_id', messageId)
    .limit(1)
    .maybeSingle();
  return !!data;
}

/**
 * Fallback replay-nonce: quando o provedor entrega message_id=null, geramos
 * um hash estável (provider|from|ts|body[:256]) e verificamos janela de 5 min
 * em openclaw_events (kind='wh.nonce'). Retorna true se já visto.
 */
async function isNonceReplay(
  client: SupabaseClient,
  provider: Provider,
  fromPhone: string | null,
  providerTsMs: number | null,
  rawBody: string,
): Promise<{ replay: boolean; hash: string }> {
  const seed = `${provider}|${fromPhone ?? ''}|${providerTsMs ?? ''}|${rawBody.slice(0, 256)}`;
  const buf = new TextEncoder().encode(seed);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  const hash = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const fiveMinAgo = new Date(Date.now() - 5 * 60_000).toISOString();
  const { data } = await client
    .from('openclaw_events')
    .select('id')
    .eq('kind', 'wh.nonce')
    .contains('payload', { hash })
    .gte('created_at', fiveMinAgo)
    .limit(1)
    .maybeSingle();
  return { replay: !!data, hash };
}

async function recordNonce(
  client: SupabaseClient,
  hash: string,
  provider: Provider,
): Promise<void> {
  await client
    .from('openclaw_events')
    .insert({
      kind: 'wh.nonce',
      level: 'info',
      source: 'webhook',
      payload: { hash, provider },
    })
    .then(
      () => undefined,
      () => undefined,
    );
}

// ─── Trace ID generator ───
function generateTraceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// ─── Form-urlencoded parser (Twilio) ───
function _parseFormBody(body: string): Record<string, string> {
  const params = new URLSearchParams(body);
  const result: Record<string, string> = {};
  for (const [k, v] of params.entries()) result[k] = v;
  return result;
}

// ─── Provider detection ───
type Provider = 'twilio' | 'meta' | 'zapi' | 'evolution' | 'unknown';

function detectProvider(headers: Headers, parsed: unknown): Provider {
  // Twilio signs with X-Twilio-Signature
  if (headers.get('x-twilio-signature')) return 'twilio';
  // Meta Cloud signs with X-Hub-Signature-256
  if (headers.get('x-hub-signature-256')) return 'meta';
  // Z-API uses an "instanceId" + "messageId" key shape
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if ('instanceId' in obj || 'phone' in obj) return 'zapi';
    if ('event' in obj && 'instance' in obj) return 'evolution';
    if ('object' in obj && obj.object === 'whatsapp_business_account') return 'meta';
  }
  return 'unknown';
}

// ─── Normalized event shape ───
interface NormalizedEvent {
  event_type: string;
  message_id: string | null;
  from_phone: string | null;
  to_phone: string | null;
  body_preview: string | null;
  /** Texto completo (body_preview e truncado em 200 e nao serve para o agente). */
  body_full: string | null;
  /** Nome da instância que recebeu (Evolution): acha o workspace quando falta o número. */
  instance_name?: string | null;
}

function normalizeEvent(provider: Provider, parsed: Record<string, unknown>): NormalizedEvent {
  switch (provider) {
    case 'twilio': {
      // Twilio form fields: MessageSid, From, To, Body, NumMedia
      const numMedia = parseInt(String(parsed.NumMedia ?? '0'), 10);
      let eventType = 'message.text';
      if (numMedia > 0) {
        const ct = String(parsed.MediaContentType0 ?? '');
        if (ct.startsWith('image/')) eventType = 'message.image';
        else if (ct.startsWith('audio/')) eventType = 'message.audio';
        else eventType = 'message.document';
      }
      return {
        event_type: eventType,
        message_id: typeof parsed.MessageSid === 'string' ? parsed.MessageSid : null,
        from_phone: typeof parsed.From === 'string' ? parsed.From.replace(/^whatsapp:/, '') : null,
        to_phone: typeof parsed.To === 'string' ? parsed.To.replace(/^whatsapp:/, '') : null,
        body_preview: typeof parsed.Body === 'string' ? parsed.Body.slice(0, 200) : null,
        body_full: typeof parsed.Body === 'string' ? parsed.Body : null,
      };
    }
    case 'meta': {
      // Meta Cloud nested shape
      const entry = (parsed.entry as Array<Record<string, unknown>> | undefined)?.[0];
      const change = (entry?.changes as Array<Record<string, unknown>> | undefined)?.[0];
      const value = change?.value as Record<string, unknown> | undefined;
      const message = (value?.messages as Array<Record<string, unknown>> | undefined)?.[0];
      if (!message) {
        // status update
        const status = (value?.statuses as Array<Record<string, unknown>> | undefined)?.[0];
        return {
          event_type: status ? `status.${String(status.status)}` : 'unknown',
          message_id: status ? String(status.id ?? '') : null,
          from_phone: status ? String(status.recipient_id ?? '') : null,
          to_phone: null,
          body_preview: null,
          body_full: null,
        };
      }
      const msgType = String(message.type ?? 'text');
      const text = (message.text as Record<string, unknown> | undefined)?.body;
      return {
        event_type: `message.${msgType}`,
        message_id: typeof message.id === 'string' ? message.id : null,
        from_phone: typeof message.from === 'string' ? message.from : null,
        to_phone:
          typeof (value?.metadata as Record<string, unknown> | undefined)?.display_phone_number ===
          'string'
            ? String((value?.metadata as Record<string, unknown>)?.display_phone_number)
            : null,
        body_preview: typeof text === 'string' ? text.slice(0, 200) : null,
        body_full: typeof text === 'string' ? text : null,
      };
    }
    case 'zapi': {
      const text = (parsed.text as Record<string, unknown> | undefined)?.message;
      return {
        event_type: 'message.text',
        message_id: typeof parsed.messageId === 'string' ? parsed.messageId : null,
        from_phone: typeof parsed.phone === 'string' ? parsed.phone : null,
        to_phone: typeof parsed.connectedPhone === 'string' ? parsed.connectedPhone : null,
        body_preview: typeof text === 'string' ? text.slice(0, 200) : null,
        body_full: typeof text === 'string' ? text : null,
      };
    }
    case 'evolution': {
      const data = parsed.data as Record<string, unknown> | undefined;
      const message = data?.message as Record<string, unknown> | undefined;
      const text =
        (message?.conversation as string | undefined) ??
        (message?.extendedTextMessage as Record<string, unknown> | undefined)?.text;
      const key = data?.key as Record<string, unknown> | undefined;
      return {
        // A Evolution também avisa o que a própria instância enviou: não é mensagem de cliente, e
        // tratar como tal faria o agente responder a si mesmo.
        event_type: key?.fromMe === true ? 'message.from_me' : 'message.text',
        message_id: typeof key?.id === 'string' ? key.id : null,
        from_phone: typeof key?.remoteJid === 'string' ? String(key.remoteJid).split('@')[0] : null,
        // `sender` é o número conectado à instância, não quem escreveu (esse é o `remoteJid`).
        to_phone: typeof parsed.sender === 'string' ? parsed.sender.split('@')[0] : null,
        body_preview: typeof text === 'string' ? text.slice(0, 200) : null,
        body_full: typeof text === 'string' ? text : null,
        instance_name: typeof parsed.instance === 'string' ? parsed.instance : null,
      };
    }
    default:
      return {
        event_type: 'unknown',
        message_id: null,
        from_phone: null,
        to_phone: null,
        body_preview: null,
        body_full: null,
      };
  }
}

// ─── HMAC validation per provider ───
async function validateSignature(
  provider: Provider,
  rawBody: string,
  headers: Headers,
  requestUrl: string,
): Promise<boolean> {
  switch (provider) {
    case 'twilio': {
      // Real Twilio HMAC-SHA1: sign (URL + sorted form params) with auth token
      const authToken = Deno.env.get('WHATSAPP_TWILIO_AUTH_TOKEN') ?? '';
      if (!authToken) return false;

      const provided = headers.get('x-twilio-signature');
      if (!provided) return false;

      // Build canonical string: URL + form-params sorted alphabetically (key+value)
      const params: Record<string, string> = {};
      try {
        const urlEncoded = new URLSearchParams(rawBody);
        for (const [k, v] of urlEncoded.entries()) params[k] = v;
      } catch {
        /* body is not form-encoded — sign URL only */
      }

      let canonical = requestUrl;
      for (const k of Object.keys(params).sort()) {
        canonical += k + params[k];
      }

      const enc = new TextEncoder();
      const key = await crypto.subtle.importKey(
        'raw',
        enc.encode(authToken),
        { name: 'HMAC', hash: 'SHA-1' },
        false,
        ['sign'],
      );
      const sigBytes = await crypto.subtle.sign('HMAC', key, enc.encode(canonical));
      const computed = btoa(String.fromCharCode(...new Uint8Array(sigBytes)));

      return constantTimeEqual(computed, provided);
    }
    case 'meta': {
      const secret = Deno.env.get('WHATSAPP_META_APP_SECRET') ?? '';
      if (!secret) return false;
      const provided = headers.get('x-hub-signature-256');
      if (!provided) return false;
      return await verifyHmac(secret, rawBody, provided, 'sha256=');
    }
    case 'zapi':
    case 'evolution': {
      const zapiToken = Deno.env.get('WHATSAPP_ZAPI_TOKEN') ?? '';
      const evoToken = Deno.env.get('WHATSAPP_EVOLUTION_TOKEN') ?? '';
      const auth = headers.get('authorization') ?? '';
      const bearer = auth.startsWith('Bearer ') ? auth.slice(7) : auth;
      if (zapiToken && constantTimeEqual(bearer, zapiToken)) return true;
      if (evoToken && constantTimeEqual(bearer, evoToken)) return true;
      return false;
    }
    default:
      return false;
  }
}

// ─── Workspace resolution by destination phone or default ───
async function resolveWorkspace(
  client: SupabaseClient,
  toPhone: string | null,
): Promise<string | null> {
  if (!toPhone) return null;
  // INT-001: `key_value` foi removida; o número vive em `encrypted_value` e só
  // sai pela função do servidor. Antes este filtro voltava 400 e a mensagem
  // recebida não achava o workspace — o bot ficava surdo.
  const { data: rows, error } = await client
    .from('workspace_secrets')
    .select('workspace_id')
    .eq('key_name', 'whatsapp_phone_number');
  if (error || !rows) return null;
  const digits = toPhone.replace(/\D/g, '');
  for (const row of rows as { workspace_id?: string }[]) {
    if (!row.workspace_id) continue;
    const value = await workspaceSecret(client, row.workspace_id, 'whatsapp_phone_number');
    if (!value) continue;
    if (value === toPhone || value.replace(/\D/g, '') === digits) return row.workspace_id;
  }
  return null;
}

/**
 * Workspace dono da instância. O nome não é único no banco: se mais de um workspace usar o mesmo,
 * ninguém recebe, para a conversa de um cliente não cair em outro.
 */
async function resolveWorkspaceByInstance(
  client: SupabaseClient,
  instanceName: string | null | undefined,
): Promise<string | null> {
  if (!instanceName) return null;
  const { data, error } = await client
    .from('openclaw_whatsapp_instances')
    .select('workspace_id')
    .eq('instance_name', instanceName)
    .not('workspace_id', 'is', null);
  if (error) {
    console.error('resolveWorkspaceByInstance falhou:', error.message);
    return null;
  }
  const donos = new Set((data ?? []).map((r: { workspace_id: string }) => r.workspace_id));
  if (donos.size > 1) console.warn('instância com mais de um workspace dono:', instanceName);
  return donos.size === 1 ? [...donos][0] : null;
}

// ─── Routing lookup ───
async function findAgentRoute(
  client: SupabaseClient,
  workspaceId: string,
  eventType: string,
): Promise<string | null> {
  const { data } = await client
    .from('agent_routing_config')
    .select('agent_id')
    .eq('workspace_id', workspaceId)
    .eq('source', 'whatsapp')
    .eq('event_type', eventType)
    .eq('is_enabled', true)
    .maybeSingle();
  return (data as { agent_id?: string } | null)?.agent_id ?? null;
}

// ─── Audit row writer ───
interface AuditRow {
  /** Nasce aqui para as mudanças de status do mesmo evento caírem na mesma linha. */
  id: string;
  workspace_id: string | null;
  event_type: string;
  provider: string;
  message_id: string | null;
  from_phone: string | null;
  to_phone: string | null;
  body_preview: string | null;
  raw_payload: Record<string, unknown>;
  signature_valid: boolean;
  routed_agent_id: string | null;
  routing_status: string;
  routing_error: string | null;
  trace_id: string;
  processed_at: string;
}

async function writeAudit(client: SupabaseClient, row: AuditRow): Promise<void> {
  // Um evento, uma linha: o status final substitui o 'routed' gravado antes da entrega.
  const { error } = await client.from('whatsapp_webhook_events').upsert(row, { onConflict: 'id' });
  if (error) {
    // 23505 = unique violation (duplicate by provider+message_id)
    if (String(error.code) === '23505') {
      console.warn('whatsapp duplicate event ignored', { message_id: row.message_id });
      return;
    }
    console.error('Audit write failed:', error.message);
  }
}

// ─── Main handler ───
serve(handlerComTelemetria('whatsapp-webhook', async (req) => {
  if (req.method === 'OPTIONS') {
    return handleCorsPreflight(req);
  }

  const identifier = getRateLimitIdentifier(req);
  const rate = await checkRateLimit(identifier, RATE_LIMITS.light);
  if (!rate.allowed) return createRateLimitResponse(rate, getCorsHeaders(req));

  // Meta verification GET handshake
  if (req.method === 'GET') {
    const url = new URL(req.url);
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');
    if (mode === 'subscribe' && challenge) {
      const expected = requireEnv('WHATSAPP_META_VERIFY_TOKEN');
      if (token === expected) {
        return new Response(challenge, {
          status: 200,
          headers: { ...getCorsHeaders(req), 'Content-Type': 'text/plain' },
        });
      }
    }
    return errorResponse(req, 'Forbidden', 403);
  }

  if (req.method !== 'POST') {
    return errorResponse(req, 'Method not allowed', 405);
  }

  const traceId = generateTraceId();
  const startTime = Date.now();
  let client;
  try {
    client = createAdminClient();
  } catch (err) {
    console.error('Service client init failed', err);
    return errorResponse(req, 'Server configuration error', 500);
  }

  // Parse body with contract validation
  const {
    data: parsed,
    error: validationError,
    rawBody,
  } = await parseBody(req, WhatsAppWebhookContracts, {
    returnRawBody: true,
    defaultVersion: 'v1',
  });

  if (validationError) {
    return validationError;
  }

  if (!parsed || !rawBody) {
    return errorResponse(req, 'Invalid request body', 400);
  }

  const provider = detectProvider(req.headers, parsed);
  const event = normalizeEvent(provider, parsed);
  const signatureValid = await validateSignature(provider, rawBody, req.headers, req.url);
  const workspaceId =
    (await resolveWorkspace(client, event.to_phone)) ??
    (await resolveWorkspaceByInstance(client, event.instance_name));

  const audit: AuditRow = {
    id: crypto.randomUUID(),
    workspace_id: workspaceId,
    event_type: event.event_type,
    provider,
    message_id: event.message_id,
    from_phone: event.from_phone,
    to_phone: event.to_phone,
    body_preview: event.body_preview,
    raw_payload: parsed,
    signature_valid: signatureValid,
    routed_agent_id: null,
    routing_status: 'pending',
    routing_error: null,
    trace_id: traceId,
    processed_at: new Date().toISOString(),
  };

  if (!signatureValid) {
    audit.routing_status = 'invalid_signature';
    audit.routing_error = 'HMAC validation failed';
    await writeAudit(client, audit);
    return jsonResponse(req, { error: 'Invalid signature', trace_id: traceId }, 401);
  }

  // Replay protection: reject events with stale provider timestamps.
  const providerTsMs = extractProviderTimestampMs(provider, req.headers, parsed);
  if (providerTsMs !== null && Math.abs(Date.now() - providerTsMs) > REPLAY_WINDOW_MS) {
    audit.routing_status = 'stale_event';
    audit.routing_error = `Timestamp outside replay window (${REPLAY_WINDOW_MS}ms)`;
    await writeAudit(client, audit);
    return jsonResponse(req, { error: 'Stale event', trace_id: traceId }, 401);
  }

  // Dedupe: silently ack duplicates so providers stop retrying.
  if (await isReplay(client, provider, event.message_id)) {
    return jsonResponse(req, { ok: true, deduped: true, trace_id: traceId }, 200);
  }

  // Fallback nonce-hash: quando o provedor não entrega message_id.
  let nonceHash: string | null = null;
  if (!event.message_id) {
    const { replay, hash } = await isNonceReplay(
      client,
      provider,
      event.from_phone,
      providerTsMs,
      rawBody,
    );
    if (replay) {
      return jsonResponse(req, { ok: true, deduped: true, via: 'nonce', trace_id: traceId }, 200);
    }
    nonceHash = hash;
    // fire-and-forget: registra o nonce para futuras janelas de 5 min
    recordNonce(client, hash, provider);
  }
  void nonceHash;

  if (!workspaceId) {
    audit.routing_status = 'no_route';
    audit.routing_error = `Phone "${event.to_phone ?? 'unknown'}" not registered in workspace_secrets${event.instance_name ? ` and instance "${event.instance_name}" not found` : ''}`;
    await writeAudit(client, audit);
    return new Response(
      JSON.stringify({ ok: true, message: 'Logged but no workspace matched', trace_id: traceId }),
      {
        headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
      },
    );
  }

  let agentId: string | null = null;
  try {
    agentId = await findAgentRoute(client, workspaceId, event.event_type);
  } catch (err) {
    audit.routing_status = 'failed';
    audit.routing_error = err instanceof Error ? err.message : String(err);
    await writeAudit(client, audit);
    return new Response(JSON.stringify({ error: 'Routing lookup failed', trace_id: traceId }), {
      status: 500,
      headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
    });
  }

  if (!agentId) {
    audit.routing_status = 'no_route';
    audit.routing_error = `No agent_routing_config for event ${event.event_type}`;
    await writeAudit(client, audit);
    return new Response(
      JSON.stringify({ ok: true, message: `No agent for ${event.event_type}`, trace_id: traceId }),
      {
        headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
      },
    );
  }

  audit.routed_agent_id = agentId;
  audit.routing_status = 'routed';
  await writeAudit(client, audit);

  // Emit trace_event for MonitoringPage
  const registrarTrace = async (status: 'ok' | 'error') => {
    try {
      const { error } = await client.from('trace_events').insert({
        event_type: 'whatsapp_webhook',
        data: {
          trace_id: traceId,
          agent_id: agentId,
          workspace_id: workspaceId,
          provider,
          whatsapp_event_type: event.event_type,
          whatsapp_message_id: event.message_id,
          from_phone: event.from_phone,
          duration_ms: Date.now() - startTime,
          status,
          spans: [
            {
              span_id: generateTraceId(),
              parent_span_id: null,
              trace_id: traceId,
              name: `whatsapp.${event.event_type}`,
              kind: 'http',
              start_time: startTime,
              end_time: Date.now(),
              duration_ms: Date.now() - startTime,
              status,
              attributes: {
                'http.method': 'POST',
                'whatsapp.provider': provider,
                'whatsapp.event': event.event_type,
                'whatsapp.message_id': event.message_id,
                'whatsapp.from': event.from_phone,
              },
              events: [],
            },
          ],
        },
      });
      // O PostgREST devolve a recusa em `error`, sem lançar: o `catch` sozinho nunca a via.
      if (error) console.error('trace_events insert failed', error.message);
    } catch (err) {
      console.error('trace_events insert failed', err);
    }
  };

  // ---------------------------------------------------------------------
  // Entrega real ao agente (auditoria 2026-12-01)
  //
  // Antes esta edge parava em `routing_status = 'routed'` e devolvia ok:true.
  // O cliente mandava a mensagem, recebia {ok:true} e o agente NUNCA era
  // acionado -- nenhuma resposta chegava ao usuario. O caminho completo ja
  // existia no `whatsapp-router` (openclaw-proxy action=chat -> whatsapp.send);
  // aqui ele e replicado para os providers que postam direto neste webhook.
  // ---------------------------------------------------------------------
  const deliverText = event.body_full ?? event.body_preview ?? '';
  const isInboundText =
    event.event_type.startsWith('message.') &&
    event.event_type !== 'message.from_me' &&
    !event.event_type.includes('status');

  if (isInboundText && deliverText && event.from_phone) {
    const { data: instance } = await client
      .from('openclaw_whatsapp_instances')
      .select('id, instance_name, workspace_id')
      .eq('workspace_id', workspaceId)
      .eq('agent_id', agentId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const instanceName = (instance as { instance_name?: string } | null)?.instance_name;

    if (!instanceName) {
      audit.routing_status = 'failed';
      audit.routing_error = `No openclaw_whatsapp_instances row for agent ${agentId}`;
      await writeAudit(client, audit);
      return jsonResponse(
        req,
        {
          ok: false,
          routed_to: agentId,
          error: 'instancia_whatsapp_nao_configurada',
          hint: 'Cadastre a instância em Integrações > WhatsApp antes de receber mensagens.',
          trace_id: traceId,
        },
        422,
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const authHeader = {
      Authorization: `Bearer ${serviceKey}`,
      'x-workspace-id': workspaceId,
      'Content-Type': 'application/json',
    };

    let replyText = '';
    try {
      const chatResp = await fetchWithTimeout(`${supabaseUrl}/functions/v1/openclaw-proxy`, {
        timeoutMs: 45_000,
        method: 'POST',
        headers: authHeader,
        body: JSON.stringify({
          action: 'chat',
          payload: {
            agent_id: agentId,
            message: deliverText,
            context: { remote_phone: event.from_phone },
          },
        }),
      });
      const chatJson = (await chatResp.json().catch(() => ({}))) as Record<string, unknown>;
      const data = chatJson.data as Record<string, unknown> | undefined;
      replyText = String(data?.reply ?? chatJson.reply ?? '').trim();
      if (!chatResp.ok) {
        throw new Error(`openclaw-proxy chat ${chatResp.status}`);
      }
    } catch (err) {
      audit.routing_status = 'failed';
      audit.routing_error = `agent_chat_failed: ${err instanceof Error ? err.message : String(err)}`;
      await writeAudit(client, audit);
      await registrarTrace('error');
      return jsonResponse(
        req,
        { ok: false, routed_to: agentId, error: 'agent_chat_failed', trace_id: traceId },
        502,
      );
    }

    if (!replyText) {
      audit.routing_status = 'failed';
      audit.routing_error = 'agent_returned_empty_reply';
      await writeAudit(client, audit);
      await registrarTrace('error');
      return jsonResponse(
        req,
        { ok: false, routed_to: agentId, error: 'empty_reply', trace_id: traceId },
        502,
      );
    }

    // Persiste outbound com o resultado do envio (mesmo padrao do whatsapp-router): a CHECK de
    // `status` nao aceita 'sending', e o insert antes do envio era recusado sem ninguem ver.
    const gravarOutbound = async (status: 'sent' | 'failed') => {
      const { error } = await client.from('openclaw_whatsapp_messages').insert({
        workspace_id: workspaceId,
        instance_id: (instance as { id?: string } | null)?.id ?? null,
        agent_id: agentId,
        remote_phone: event.from_phone,
        direction: 'outbound',
        body: replyText,
        status,
        metadata: { source: 'whatsapp-webhook', trace_id: traceId },
      });
      if (error) console.error('outbound nao gravado:', error.message);
    };

    try {
      const sendResp = await fetchWithTimeout(`${supabaseUrl}/functions/v1/openclaw-proxy`, {
        timeoutMs: 30_000,
        method: 'POST',
        headers: {
          ...authHeader,
          'Idempotency-Key': `wa-send-${event.message_id ?? traceId}`,
        },
        body: JSON.stringify({
          action: 'whatsapp.send',
          payload: {
            instance_name: instanceName,
            to: event.from_phone,
            body: replyText,
          },
        }),
      });
      if (!sendResp.ok) throw new Error(`whatsapp.send ${sendResp.status}`);
      await gravarOutbound('sent');
    } catch (err) {
      audit.routing_status = 'failed';
      audit.routing_error = `send_failed: ${err instanceof Error ? err.message : String(err)}`;
      await writeAudit(client, audit);
      await gravarOutbound('failed');
      await registrarTrace('error');
      return jsonResponse(
        req,
        { ok: false, routed_to: agentId, error: 'send_failed', trace_id: traceId },
        502,
      );
    }

    await registrarTrace('ok');
    return jsonResponse(
      req,
      { ok: true, routed_to: agentId, provider, replied: true, trace_id: traceId },
      200,
    );
  }

  await registrarTrace('ok');

  return new Response(
    JSON.stringify({ ok: true, routed_to: agentId, provider, trace_id: traceId }),
    {
      headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
    },
  );
}));
