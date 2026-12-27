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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Chave de dedupe de quem ainda manda a v1 sem `event_id`: o mesmo corpo é o mesmo evento. */
async function hashDoCorpo(rawBody: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawBody));
  return `sha256:${Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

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
    const { type, workspace_id, instance_name, data } = validation.data;
    // A v1 aceita `workspace_id` ausente ou fora do formato, mas o evento não tem onde ser gravado:
    // recusa nomeando o campo em vez de deixar o banco devolver um 500 opaco.
    if (!workspace_id || !UUID.test(workspace_id)) {
      return json(
        422,
        buildValidationErrorBody([
          { field: 'workspace_id', message: 'Required uuid', code: 'invalid_format' },
        ]),
      );
    }
    const event_id = validation.data.event_id || (await hashDoCorpo(rawBody));

    const supabase = supabaseAudit;

    // Dedupe atômico: o INSERT esbarra no índice único (workspace_id, source, external_event_id)
    // e volta 23505. Sem check-then-insert, sem corrida.
    let eventoId: string | null = null;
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
      if (code !== '23505') {
        await emitEvent(
          supabase,
          'webhook_persist_error',
          'error',
          { event_id, message: insertErr.message },
          workspace_id,
        );
        return json(500, { error: 'persist_failed' });
      }
      // Reentrega. Se a primeira tentativa falhou depois de gravar o evento, esta processa de novo;
      // o filtro por `failed` no UPDATE deixa só uma reentrega assumir.
      const { data: retomado } = await supabase
        .from('webhook_events')
        .update({ status: 'received', response_code: 200, error: null })
        .eq('workspace_id', workspace_id)
        .eq('source', 'openclaw')
        .eq('external_event_id', event_id)
        .eq('status', 'failed')
        .select('id');
      eventoId = (retomado?.[0] as { id?: string } | undefined)?.id ?? null;
      if (!eventoId) {
        await emitEvent(
          supabase,
          'webhook_deduped',
          'info',
          { event_id, source: 'openclaw' },
          workspace_id,
        );
        return json(200, { ok: true, deduped: true });
      }
    } else {
      if (!inserted) return json(200, { ok: true, deduped: true });
      eventoId = (inserted as { id: string }).id;
    }

    // Evento que não foi processado não pode voltar 200: o OpenClaw daria a mensagem por entregue.
    const falhar = async (status: number, error: string, detalhe?: string) => {
      await supabase
        .from('webhook_events')
        .update({ status: 'failed', response_code: status, error: detalhe ?? error })
        .eq('id', eventoId);
      await emitEvent(
        supabase,
        `webhook_${error}`,
        'error',
        { event_id, type, instance_name, message: detalhe },
        workspace_id,
      );
      return json(status, { error, event_id });
    };

    // Localiza a instância WhatsApp
    const { data: instance, error: instanceErr } = await supabase
      .from('openclaw_whatsapp_instances')
      .select('id, workspace_id')
      .eq('workspace_id', workspace_id)
      .eq('instance_name', instance_name ?? '')
      .maybeSingle();
    if (instanceErr) return await falhar(500, 'instance_lookup_failed', instanceErr.message);
    if (!instance) return await falhar(404, 'instance_not_found');

    let gravacaoErr: { message: string } | null = null;
    if (type === 'message.inbound') {
      const d = (data ?? {}) as Record<string, unknown>;
      const { error } = await supabase.from('openclaw_whatsapp_messages').insert({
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
      gravacaoErr = error;
    } else if (type === 'instance.status') {
      const d = (data ?? {}) as Record<string, unknown>;
      const { error } = await supabase
        .from('openclaw_whatsapp_instances')
        .update({
          status: (d.status as string) ?? 'connected',
          phone_number: (d.phone_number as string) ?? null,
          last_seen_at: new Date().toISOString(),
        })
        .eq('id', instance.id);
      gravacaoErr = error;
    } else if (type === 'instance.disconnected') {
      const { error } = await supabase
        .from('openclaw_whatsapp_instances')
        .update({ status: 'disconnected', last_seen_at: new Date().toISOString() })
        .eq('id', instance.id);
      gravacaoErr = error;
    }
    if (gravacaoErr) return await falhar(500, 'process_failed', gravacaoErr.message);

    await supabase.from('webhook_events').update({ status: 'processed' }).eq('id', eventoId);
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
