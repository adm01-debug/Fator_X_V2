/**
 * openclaw-webhook — recebe eventos do runtime OpenClaw (WhatsApp inbound,
 * status de instância, disconnects) com HMAC obrigatório e idempotência.
 *
 * Contrato do body (JSON):
 * {
 *   "event_id": "evt_...",           // dedupe key
 *   "type": "message.inbound" | "instance.status" | "instance.disconnected",
 *   "workspace_id": "uuid",
 *   "instance_name": "promo-brindes",
 *   "data": { ... }
 * }
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  handleCorsPreflight,
  getCorsHeaders,
  buildValidationErrorBody,
  UNSUPPORTED_VERSION_CODE,
} from '../_shared/cors.ts';
import { verifyHmacSignature } from '../_shared/security.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
} from '../_shared/rate-limiter.ts';
import { OpenclawWebhookContracts } from '../_shared/contracts.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { formatZodErrors } from '../_shared/validation.ts';

// `parseBody` não serve aqui: o corpo cru é lido antes, para o HMAC. A resolução
// de versão e o envelope 422, porém, são os mesmos do helper compartilhado — era
// um `formatZodError` local replicando `{ error, code, message, fields }`.
// O padrão continua sendo a v2 estrita; `x-api-version: v1` é a janela de
// depreciação para quem ainda manda o payload permissivo.

const WEBHOOK_LIMIT = { windowMs: 60_000, maxRequests: 300, name: 'openclaw-webhook' };

async function emitEvent(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  supabase: any,
  kind: string,
  level: 'info' | 'warn' | 'error',
  payload: Record<string, unknown>,
  workspaceId?: string | null,
) {
  try {
    await supabase.from('openclaw_events').insert({
      workspace_id: workspaceId ?? null,
      kind,
      level,
      source: 'webhook',
      payload,
    });
  } catch {
    /* best-effort */
  }
}

const MAX_BODY = 1024 * 1024; // 1MB

Deno.serve(
  handlerComTelemetria('openclaw-webhook', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);
    const corsHeaders = getCorsHeaders(req);
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

    // Rate limit por IP (defense-in-depth junto ao HMAC)
    const rl = checkRateLimit(getRateLimitIdentifier(req), WEBHOOK_LIMIT);
    if (!rl.allowed) return createRateLimitResponse(rl, corsHeaders);

    const rawBody = await req.text();
    if (rawBody.length > MAX_BODY) return json(413, { error: 'payload_too_large' });

    const signature = req.headers.get('x-openclaw-signature') ?? '';
    if (!signature) return json(401, { error: 'missing_signature' });

    const secret = Deno.env.get('OPENCLAW_WEBHOOK_SECRET') ?? '';
    if (!secret) return json(500, { error: 'webhook_secret_not_configured' });

    // Replay protection: x-openclaw-timestamp (unix ms) is MANDATORY, window ±5min.
    // Omitting the timestamp header is rejected to prevent replay attacks.
    const tsHeader = req.headers.get('x-openclaw-timestamp');
    if (!tsHeader) {
      return json(401, { error: 'missing_timestamp' });
    }
    const REPLAY_WINDOW_MS = 5 * 60 * 1000;
    const ts = Number(tsHeader);
    if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > REPLAY_WINDOW_MS) {
      return json(401, { error: 'stale_or_invalid_timestamp' });
    }

    const supabaseAudit = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { persistSession: false } },
    );

    // Assinatura cobre timestamp+body para prevenir replay com body reutilizado
    const signedPayload = `${tsHeader}.${rawBody}`;
    const valid = await verifyHmacSignature(signedPayload, signature, secret);
    if (!valid) {
      await emitEvent(supabaseAudit, 'hmac_invalid', 'warn', { ip: getRateLimitIdentifier(req) });
      return json(401, { error: 'invalid_signature' });
    }

    let rawPayload: unknown;
    try {
      rawPayload = JSON.parse(rawBody);
    } catch {
      return json(400, { error: 'invalid_json' });
    }

    const versao = req.headers.get('x-api-version') ?? 'v2';
    const contrato = OpenclawWebhookContracts[versao as keyof typeof OpenclawWebhookContracts];
    if (!contrato) {
      return json(
        400,
        buildValidationErrorBody(
          [
            {
              field: 'x-api-version',
              message: 'Unsupported contract version',
              code: 'invalid_value',
            },
          ],
          { code: UNSUPPORTED_VERSION_CODE },
        ),
      );
    }
    const validation = contrato.safeParse(rawPayload);
    if (!validation.success) {
      return json(422, buildValidationErrorBody(formatZodErrors(validation.error)));
    }
    const { event_id, type, workspace_id, instance_name, data } = validation.data;

    const supabase = supabaseAudit;

    // Dedupe atômico: INSERT + ON CONFLICT (source, external_event_id).
    // Elimina race condition do padrão check-then-insert.
    const { data: inserted, error: insertErr } = await supabase
      .from('webhook_events')
      .insert({
        workspace_id,
        source: 'openclaw',
        external_event_id: event_id,
        method: 'POST',
        headers: {},
        body: rawPayload as unknown as Record<string, unknown>,
        status: 'received',
        response_code: 200,
      })
      .select('id')
      .maybeSingle();

    if (insertErr) {
      // Código 23505 = unique_violation → duplicata legítima
      const code = (insertErr as { code?: string }).code;
      if (code === '23505') {
        await emitEvent(
          supabase,
          'webhook_deduped',
          'info',
          { event_id, source: 'openclaw' },
          workspace_id,
        );
        return json(200, { ok: true, deduped: true });
      }
      await emitEvent(
        supabase,
        'webhook_persist_error',
        'error',
        { event_id, message: insertErr.message },
        workspace_id,
      );
      return json(500, { error: 'persist_failed' });
    }
    if (!inserted) {
      return json(200, { ok: true, deduped: true });
    }

    // Localiza a instância WhatsApp
    const { data: instance } = await supabase
      .from('openclaw_whatsapp_instances')
      .select('id, workspace_id')
      .eq('workspace_id', workspace_id)
      .eq('instance_name', instance_name ?? '')
      .maybeSingle();

    if (type === 'message.inbound' && instance) {
      const d = (data ?? {}) as Record<string, unknown>;
      await supabase.from('openclaw_whatsapp_messages').insert({
        workspace_id,
        instance_id: instance.id,
        agent_id: (d.agent_id as string) ?? null,
        external_message_id: (d.message_id as string) ?? null,
        remote_phone: String(d.from ?? 'unknown'),
        direction: 'inbound',
        body: (d.body as string) ?? null,
        media_url: (d.media_url as string) ?? null,
        status: 'received',
        metadata: d,
      });
    } else if (type === 'instance.status' && instance) {
      const d = (data ?? {}) as Record<string, unknown>;
      await supabase
        .from('openclaw_whatsapp_instances')
        .update({
          status: (d.status as string) ?? 'connected',
          phone_number: (d.phone_number as string) ?? null,
          last_seen_at: new Date().toISOString(),
        })
        .eq('id', instance.id);
    } else if (type === 'instance.disconnected' && instance) {
      await supabase
        .from('openclaw_whatsapp_instances')
        .update({ status: 'disconnected', last_seen_at: new Date().toISOString() })
        .eq('id', instance.id);
    }

    await emitEvent(
      supabase,
      `received:${type}`,
      'info',
      { event_id, instance_name },
      workspace_id,
    );
    return json(200, { ok: true, event_id });
  }),
);
