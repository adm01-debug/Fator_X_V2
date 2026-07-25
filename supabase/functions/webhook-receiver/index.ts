import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { z } from "https://esm.sh/zod@3.23.8";
import {
  handleCorsPreflight,
  getCorsHeaders,
  checkRateLimitFromRequest,
  createRateLimitResponse,
  createAdminClient,
  jsonResponse,
  errorResponse,
} from "../_shared/mod.ts";
import { verifyHmac } from "../_shared/webhookSignature.ts";
import {
  buildWebhookDedupKey,
  claimIdempotencyKey,
  saveWebhookIdempotency,
} from "../_shared/idempotency.ts";

const MAX_BODY_SIZE = 10 * 1024 * 1024; // 10 MB

const WebhookReceiverSchema = z.object({
  event_type: z.string().min(1).optional(),
  payload: z.record(z.unknown()).optional(),
  timestamp: z.string().datetime().optional(),
  source: z.string().min(1).optional(),
});

serve(async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  const corsHeaders = getCorsHeaders(req);

  const rateLimitResult = await checkRateLimit(req, { preset: "standard" });
  if (rateLimitResult) return rateLimitResult;

  try {
    // ── 1. Extrair body ANTES de qualquer parsing (evita double-read do stream) ──
    let rawBody: string;
    let parsedBody: Record<string, unknown>;
    try {
      rawBody = await req.clone().text();
    } catch {
      return new Response(JSON.stringify({ error: 'Failed to read request body' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (rawBody.length > MAX_BODY_SIZE) {
      return new Response(JSON.stringify({ error: `Request body too large (max ${MAX_BODY_SIZE / 1024 / 1024}MB)` }), {
        status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid JSON body' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ── 2. Extrair parâmetros da URL ───────────────────────────────────────────
    const url = new URL(req.url);
    const webhookPath = url.searchParams.get('path');
    if (!webhookPath) {
      return errorResponse(req, 'Missing webhook path parameter', 400);
    }

    const supabase = createAdminClient();

    // ── 3. Buscar endpoint ─────────────────────────────────────────────────────
    const { data: webhook, error: fetchError } = await supabase
      .from('webhook_endpoints')
      .select('*')
      .eq('path', webhookPath)
      .eq('status', 'active')
      .single();

    if (fetchError || !webhook) {
      return errorResponse(req, 'Webhook not found or inactive', 404);
    }

    // ── 4. Verificar método HTTP ───────────────────────────────────────────────
    if (!webhook.methods.includes(req.method)) {
      return errorResponse(req, `Method ${req.method} not allowed`, 405);
    }

    // ── 5. Obter headers e IP (já lidos de req.headers) ─────────────────────
    const headers: Record<string, string> = {};
    req.headers.forEach((v, k) => { headers[k] = v; });
    const sourceIp = headers['x-forwarded-for']?.split(',')[0]?.trim()
      ?? headers['x-real-ip']
      ?? 'unknown';

    // ── 6. DEDUP ANTES DO AUTH — atomic claim (evita race condition) ──────────
    // Estratégia: x-github-delivery → idempotency-key → body-hash → IP+bucket
    const dedupKey = await buildWebhookDedupKey(webhook.id, req, rawBody);
    const claimed = await claimIdempotencyKey(supabase, dedupKey);

    if (!claimed) {
      // Outro processo jáClaimou → dedup hit → log e retorna 200 idempotente
      await logEvent(supabase, webhook.id, req.method, headers, {}, parsedBody, sourceIp, 'dedup_rejected', 200, dedupKey);
      return jsonResponse(req, {
        success: true,
        deduped: true,
        webhook_id: webhook.id,
        message: 'Request already processed (idempotent)',
      });
    }

    // ── 7. IP whitelist check ───────────────────────────────────────────────────
    if (webhook.ip_whitelist && webhook.ip_whitelist.length > 0) {
      if (!webhook.ip_whitelist.includes(sourceIp)) {
        const resp = errorResponse(req, 'IP not whitelisted', 403);
        await saveWebhookIdempotency(dedupKey, 403, { error: 'IP not whitelisted' }, supabase);
        await logEvent(supabase, webhook.id, req.method, headers, {}, parsedBody, sourceIp, 'rejected', 403, dedupKey);
        return resp;
      }
    }

    // ── 8. Auth (HMAC / Bearer / API Key) ─────────────────────────────────────
    if (webhook.auth_type === 'hmac_sha256') {
      if (!webhook.secret) {
        await saveWebhookIdempotency(dedupKey, 500, { error: 'Webhook secret not configured' }, supabase);
        await logEvent(supabase, webhook.id, req.method, headers, {}, parsedBody, sourceIp, 'error', 500, dedupKey);
        return errorResponse(req, 'Webhook secret not configured', 500);
      }
      const signature = headers['x-hub-signature-256'] || headers['x-signature'] || '';
      if (!signature) {
        await saveWebhookIdempotency(dedupKey, 401, { error: 'Missing signature' }, supabase);
        await logEvent(supabase, webhook.id, req.method, headers, {}, parsedBody, sourceIp, 'rejected', 401, dedupKey);
        return errorResponse(req, 'Missing signature', 401);
      }
      const valid = await verifyHmac(webhook.secret, rawBody, signature);
      if (!valid) {
        await saveWebhookIdempotency(dedupKey, 401, { error: 'Invalid signature' }, supabase);
        await logEvent(supabase, webhook.id, req.method, headers, {}, parsedBody, sourceIp, 'rejected', 401, dedupKey);
        return errorResponse(req, 'Invalid signature', 401);
      }
    } else if (webhook.auth_type === 'bearer') {
      const token = (headers['authorization'] || '').replace('Bearer ', '');
      if (!token || token !== webhook.secret) {
        await saveWebhookIdempotency(dedupKey, 401, { error: 'Invalid bearer token' }, supabase);
        await logEvent(supabase, webhook.id, req.method, headers, {}, parsedBody, sourceIp, 'rejected', 401, dedupKey);
        return errorResponse(req, 'Invalid bearer token', 401);
      }
    } else if (webhook.auth_type === 'api_key') {
      const apiKey = headers['x-api-key'] || url.searchParams.get('api_key') || '';
      if (!apiKey || apiKey !== webhook.secret) {
        await saveWebhookIdempotency(dedupKey, 401, { error: 'Invalid API key' }, supabase);
        await logEvent(supabase, webhook.id, req.method, headers, {}, parsedBody, sourceIp, 'rejected', 401, dedupKey);
        return errorResponse(req, 'Invalid API key', 401);
      }
    } else if (!webhook.is_public) {
      await saveWebhookIdempotency(dedupKey, 401, { error: 'Authentication required' }, supabase);
      await logEvent(supabase, webhook.id, req.method, headers, {}, parsedBody, sourceIp, 'rejected', 401, dedupKey);
      return errorResponse(req, 'Authentication required', 401);
    }

    // ── 9. Validar payload com Zod (se schema definido) ───────────────────────
    if (webhook.contract_schema) {
      try {
        const parsed = WebhookReceiverSchema.safeParse(parsedBody);
        if (!parsed.success) {
          await saveWebhookIdempotency(dedupKey, 422, { error: 'Invalid payload', details: parsed.error.flatten() }, supabase);
          await logEvent(supabase, webhook.id, req.method, headers, {}, parsedBody, sourceIp, 'validation_failed', 422, dedupKey);
          return jsonResponse(req, { error: 'Invalid payload', details: parsed.error.flatten() }, 422);
        }
        parsedBody = parsed.data as Record<string, unknown>;
      } catch {
        // JSON parse já feito no passo 1
      }
    }

    // ── 10. Parse query params ─────────────────────────────────────────────────
    const queryParams: Record<string, string> = {};
    url.searchParams.forEach((v, k) => { if (k !== 'path') queryParams[k] = v; });

    // ── 11. Log event + processar ──────────────────────────────────────────────
    const startTime = Date.now();
    await logEvent(supabase, webhook.id, req.method, headers, queryParams, parsedBody, sourceIp, 'processed', 200, dedupKey);
    await supabase.rpc('increment_webhook_counter', { webhook_uuid: webhook.id });
    const processingTime = Date.now() - startTime;

    const responseBody = {
      success: true,
      webhook_id: webhook.id,
      processing_time_ms: processingTime,
      target: { type: webhook.target_type, id: webhook.target_id },
    };

    // ── 12. Salvar resultado idempotente ────────────────────────────────────────
    await saveWebhookIdempotency(dedupKey, 200, responseBody, supabase);

    return jsonResponse(req, responseBody);

  // ── 13. Catch — SEMPRE sanitizado ─────────────────────────────────────────
  } catch (error) {
    console.error('[webhook-receiver] fatal error:', error);
    return errorResponse(req, 'Erro interno ao processar webhook.', 500);
  }
});

async function logEvent(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  webhookId: string,
  method: string,
  headers: Record<string, string>,
  queryParams: Record<string, string>,
  body: Record<string, unknown>,
  sourceIp: string,
  status: string,
  responseCode: number,
  dedupKey: string | null = null,
) {
  await supabase.from('webhook_events').insert({
    webhook_id: webhookId,
    method,
    headers,
    query_params: queryParams,
    body,
    source_ip: sourceIp,
    status,
    response_code: responseCode,
    external_event_id: dedupKey,
  }).catch((err: unknown) => console.error('[webhook-receiver] logEvent failed:', err));
}

