import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  handleCorsPreflight,
  getCorsHeaders,
  checkRateLimit,
  getRateLimitIdentifier,
  createRateLimitResponse,
  RATE_LIMITS,
  createAdminClient,
  jsonResponse,
  errorResponse,
  parseBody,
  constantTimeEqual,
} from '../_shared/mod.ts';
import { WebhookReceiverContracts } from '../_shared/contracts.ts';
import { verifyHmac } from '../_shared/webhookSignature.ts';
import { pickSafeHeaders } from '../_shared/webhookHeaders.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

serve(
  handlerComTelemetria('webhook-receiver', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);
    const corsHeaders = getCorsHeaders(req);

    const identifier = getRateLimitIdentifier(req);
    const rateLimit = await checkRateLimit(identifier, RATE_LIMITS.standard);
    if (!rateLimit.allowed) return createRateLimitResponse(rateLimit, corsHeaders);

    try {
      const url = new URL(req.url);
      const webhookPath = url.searchParams.get('path');

      if (!webhookPath) {
        return errorResponse(req, 'Missing webhook path parameter', 400);
      }

      const supabase = createAdminClient();

      // Find webhook endpoint
      const { data: webhook, error: fetchError } = await supabase
        .from('webhook_endpoints')
        .select('*')
        .eq('path', webhookPath)
        .eq('status', 'active')
        .single();

      if (fetchError || !webhook) {
        return errorResponse(req, 'Webhook not found or inactive', 404);
      }

      // Verify method
      if (!webhook.methods.includes(req.method)) {
        return errorResponse(req, `Method ${req.method} not allowed`, 405);
      }

      // Parse body with versioned contract validation
      const {
        data: body,
        error: validationError,
        rawBody,
      } = await parseBody(req, WebhookReceiverContracts, {
        returnRawBody: true,
        defaultVersion: 'v1',
      });

      if (validationError) {
        return validationError;
      }

      // Parse query params
      const queryParams: Record<string, string> = {};
      url.searchParams.forEach((v, k) => {
        if (k !== 'path') queryParams[k] = v;
      });

      // Get headers
      const headers: Record<string, string> = {};
      req.headers.forEach((v, k) => {
        headers[k] = v;
      });

      // IP check
      const sourceIp =
        headers['x-forwarded-for']?.split(',')[0] || headers['x-real-ip'] || 'unknown';
      if (webhook.ip_whitelist && webhook.ip_whitelist.length > 0) {
        if (!webhook.ip_whitelist.includes(sourceIp)) {
          await logEvent(
            supabase,
            webhook,
            req.method,
            headers,
            queryParams,
            body,
            sourceIp,
            'rejected',
            403,
          );
          return errorResponse(req, 'IP not whitelisted', 403);
        }
      }

      // Auth verification (HMAC is mandatory for 10/10 if configured)
      if (webhook.auth_type === 'hmac_sha256') {
        const signature = headers['x-hub-signature-256'] || headers['x-signature'] || '';
        if (!signature || !webhook.secret) {
          await logEvent(
            supabase,
            webhook,
            req.method,
            headers,
            queryParams,
            body,
            sourceIp,
            'rejected',
            401,
          );
          return errorResponse(req, 'Missing signature or secret', 401);
        }
        if (!rawBody) {
          console.error('webhook-receiver: rawBody missing after parse');
          return errorResponse(req, 'Internal server error', 500);
        }
        const valid = await verifyHmac(webhook.secret, rawBody, signature);
        if (!valid) {
          await logEvent(
            supabase,
            webhook,
            req.method,
            headers,
            queryParams,
            body,
            sourceIp,
            'rejected',
            401,
          );
          return errorResponse(req, 'Invalid signature', 401);
        }
      } else if (webhook.auth_type === 'bearer') {
        const authHeader = headers['authorization'] || '';
        const token = authHeader.replace('Bearer ', '');
        if (!token || !webhook.secret || !constantTimeEqual(token, webhook.secret)) {
          await logEvent(
            supabase,
            webhook,
            req.method,
            headers,
            queryParams,
            body,
            sourceIp,
            'rejected',
            401,
          );
          return errorResponse(req, 'Invalid bearer token', 401);
        }
      } else if (webhook.auth_type === 'api_key') {
        const apiKey = headers['x-api-key'] || url.searchParams.get('api_key') || '';
        if (!apiKey || !webhook.secret || !constantTimeEqual(apiKey, webhook.secret)) {
          await logEvent(
            supabase,
            webhook,
            req.method,
            headers,
            queryParams,
            body,
            sourceIp,
            'rejected',
            401,
          );
          return errorResponse(req, 'Invalid API key', 401);
        }
      } else {
        // Lista branca: só os três auth_type verificados acima passam. `'none'`,
        // `'header'` e `'basic'` são permitidos pela CHECK da coluna, mas não têm
        // verificação implementada — negar por padrão impede que um valor novo
        // (ou um desses) entre sem credencial. `is_public` deixou de abrir
        // exceção: o `path` já é gerado aleatoriamente e funciona como segredo
        // fraco; webhook sem assinatura não tem caso de uso legítimo aqui.
        await logEvent(
          supabase,
          webhook,
          req.method,
          headers,
          queryParams,
          body,
          sourceIp,
          'rejected',
          401,
        );
        return errorResponse(req, `Unsupported auth_type: ${String(webhook.auth_type)}`, 401);
      }

      // Dedupe: se o provedor enviou um event id conhecido, ignora duplicatas.
      const externalEventId =
        headers['x-github-delivery'] ||
        headers['x-event-id'] ||
        headers['x-request-id'] ||
        headers['x-idempotency-key'] ||
        (typeof body === 'object' && body !== null
          ? ((body as Record<string, unknown>).id as string | undefined)
          : undefined) ||
        null;

      // Log event (atomic dedup via INSERT + ON CONFLICT to avoid race condition)
      const startTime = Date.now();
      const { error: insertError } = await supabase.from('webhook_events').insert({
        // NOT NULL no banco: sem o workspace o insert falhava e todo webhook recebia 500.
        workspace_id: webhook.workspace_id,
        webhook_id: webhook.id,
        method: req.method,
        headers: pickSafeHeaders(headers),
        query_params: queryParams,
        body,
        source_ip: sourceIp,
        status: 'processed',
        response_code: 200,
        external_event_id: externalEventId,
      });

      if (insertError) {
        // Postgres unique_violation (23505) = duplicate event → return deduped
        if ((insertError as { code?: string }).code === '23505') {
          return jsonResponse(req, { success: true, deduped: true, webhook_id: webhook.id });
        }
        throw new Error(insertError.message);
      }

      // Update counter
      await supabase.rpc('increment_webhook_counter', { webhook_uuid: webhook.id });

      const processingTime = Date.now() - startTime;

      return jsonResponse(req, {
        success: true,
        webhook_id: webhook.id,
        processing_time_ms: processingTime,
        target: { type: webhook.target_type, id: webhook.target_id },
      });
    } catch (error) {
      console.error('webhook-receiver error:', error);
      return errorResponse(req, 'Internal server error', 500);
    }
  }),
);

async function logEvent(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  supabase: any,
  webhook: { id: string; workspace_id: string },
  method: string,
  headers: Record<string, string>,
  queryParams: Record<string, string>,
  body: Record<string, unknown>,
  sourceIp: string,
  status: string,
  responseCode: number,
  externalEventId: string | null = null,
) {
  const { error } = await supabase.from('webhook_events').insert({
    workspace_id: webhook.workspace_id,
    webhook_id: webhook.id,
    method,
    // Etapa 061: a redacao fica aqui, no ponto de gravacao, e nao nos 6 chamadores —
    // assim nenhum caminho novo escapa dela por esquecimento.
    headers: pickSafeHeaders(headers),
    query_params: queryParams,
    body,
    source_ip: sourceIp,
    status,
    response_code: responseCode,
    external_event_id: externalEventId,
  });
  if (error) console.error('webhook-receiver: evento recusado não foi registrado:', error.message);
}
