import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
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
  requireEnv,
} from '../_shared/mod.ts';
import { WebhookReceiverContracts } from '../_shared/contracts.ts';
import { verifyHmac } from '../_shared/webhookSignature.ts';
import { pickSafeHeaders } from '../_shared/webhookHeaders.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { despachar, temAlvo } from './despacho.ts';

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

      // GUARD: modo de teste do painel ("Testar agora"), pedido na URL com `teste=1`. O segredo do
      // endpoint não chega ao navegador, então quem prova o direito é o JWT de um administrador do
      // workspace DO ENDPOINT, conferido aqui. Sem `teste=1`, só a credencial do webhook vale.
      const modoTeste = url.searchParams.get('teste') === '1';
      if (modoTeste) {
        const recusa = await recusarTestador(req, supabase, webhook.workspace_id);
        if (recusa) return recusa;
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
        if (k !== 'path' && k !== 'teste') queryParams[k] = v;
      });

      // Get headers
      const headers: Record<string, string> = {};
      req.headers.forEach((v, k) => {
        headers[k] = v;
      });

      // IP check
      const sourceIp =
        headers['x-forwarded-for']?.split(',')[0] || headers['x-real-ip'] || 'unknown';
      if (!modoTeste && webhook.ip_whitelist && webhook.ip_whitelist.length > 0) {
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
      if (modoTeste) {
        // Administrador do workspace já conferido acima.
      } else if (webhook.auth_type === 'hmac_sha256') {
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
      // O teste tem id próprio: repetir o teste não pode virar duplicata, nem ocupar o id de um
      // evento real que ainda vai chegar.
      const externalEventId = modoTeste
        ? `teste:${crypto.randomUUID()}`
        : headers['x-github-delivery'] ||
          headers['x-event-id'] ||
          headers['x-request-id'] ||
          headers['x-idempotency-key'] ||
          (typeof body === 'object' && body !== null
            ? ((body as Record<string, unknown>).id as string | undefined)
            : undefined) ||
          null;

      // Log event (atomic dedup via INSERT + ON CONFLICT to avoid race condition)
      const startTime = Date.now();
      const { data: evento, error: insertError } = await supabase
        .from('webhook_events')
        .insert({
          // NOT NULL no banco: sem o workspace o insert falhava e todo webhook recebia 500.
          workspace_id: webhook.workspace_id,
          webhook_id: webhook.id,
          method: req.method,
          headers: pickSafeHeaders(headers),
          query_params: queryParams,
          body,
          source_ip: sourceIp,
          // Vira `processed` ou `failed` depois que o alvo do endpoint responde.
          status: 'received',
          response_code: 200,
          external_event_id: externalEventId,
          source: modoTeste ? 'teste_manual' : null,
        })
        .select('id')
        .single();

      if (insertError) {
        // Postgres unique_violation (23505) = duplicate event → return deduped
        if ((insertError as { code?: string }).code === '23505') {
          return jsonResponse(req, { success: true, deduped: true, webhook_id: webhook.id });
        }
        throw new Error(insertError.message);
      }

      // Update counter (teste não é entrega recebida)
      if (!modoTeste) {
        await supabase.rpc('increment_webhook_counter', { webhook_uuid: webhook.id });
      }

      const entregar = async () => {
        const r = await despachar(supabase, webhook, body);
        if (r.status !== 'received') {
          const { error } = await supabase
            .from('webhook_events')
            .update({
              status: r.status,
              error: r.erro,
              response_body: r.saida,
              processing_time_ms: Date.now() - startTime,
            })
            .eq('id', evento.id);
          if (error) console.error('webhook-receiver: resultado não gravado:', error.message);
        }
        return r;
      };
      // Quem envia espera poucos segundos e um agente leva mais que isso: a entrega real segue
      // depois da resposta. O teste do painel espera, porque existe para mostrar o resultado.
      const emSegundoPlano = (
        globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }
      ).EdgeRuntime?.waitUntil;
      let entrega: Awaited<ReturnType<typeof entregar>> | null = null;
      if (!modoTeste && emSegundoPlano && temAlvo(webhook)) {
        emSegundoPlano.call((globalThis as { EdgeRuntime?: unknown }).EdgeRuntime, entregar());
      } else entrega = await entregar();

      const processingTime = Date.now() - startTime;

      return jsonResponse(req, {
        success: true,
        test: modoTeste,
        webhook_id: webhook.id,
        event_id: evento.id,
        dispatched: temAlvo(webhook),
        ...(entrega && { status: entrega.status, error: entrega.erro }),
        processing_time_ms: processingTime,
        target: { type: webhook.target_type, id: webhook.target_id },
      });
    } catch (error) {
      console.error('webhook-receiver error:', error);
      return errorResponse(req, 'Internal server error', 500);
    }
  }),
);

/** Recusa do modo de teste, ou `null` quando quem chama administra o workspace do endpoint. */
async function recusarTestador(
  req: Request,
  supabase: ReturnType<typeof createAdminClient>,
  workspaceDoEndpoint: string,
): Promise<Response | null> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return errorResponse(req, 'Missing Authorization header', 401);
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return errorResponse(req, 'Invalid or expired token', 401);
  // Com a sessão do usuário: `is_workspace_admin` compara `_user_id` com `auth.uid()`, que é vazio
  // na service_role, e responderia "não" até para o administrador.
  const doUsuario = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: ehAdmin, error: erroAdmin } = await doUsuario.rpc('is_workspace_admin', {
    _user_id: data.user.id,
    _workspace_id: workspaceDoEndpoint,
  });
  if (erroAdmin) {
    console.error('webhook-receiver: papel do testador não conferido:', erroAdmin.message);
    return errorResponse(req, 'Internal server error', 500);
  }
  return ehAdmin === true ? null : errorResponse(req, 'Forbidden: workspace admin required', 403);
}

async function logEvent(
  supabase: ReturnType<typeof createAdminClient>,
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
