/**
 * slack-events-webhook (verify_jwt=false)
 *
 * Recebe eventos do Slack (Events API), valida HMAC v0, dedup por event_id,
 * roteia app_mention / message.im para o agente configurado e responde na thread.
 */
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
} from '../_shared/mod.ts';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
} from '../_shared/mod.ts';
import { verifySlackSignature, slackApiCall, isDuplicateEvent } from '../_shared/slack.ts';
import { SlackEventsWebhookContracts } from '../_shared/contracts.ts';
import { UNSUPPORTED_VERSION_CODE, validationErrorResponse } from '../_shared/cors.ts';
import { formatZodErrors } from '../_shared/validation.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { AI_CHAT_MODEL } from '../_shared/ai-provider.ts';
import { chamarGatewayComoServico } from '../_shared/gatewayServico.ts';
import {
  lerDoGateway,
  perguntarAoAgente,
  type RespostaDoAgente,
} from '../agent-invoke/servico.ts';

interface SlackEventEnvelope {
  type: 'url_verification' | 'event_callback';
  challenge?: string;
  team_id?: string;
  event_id?: string;
  event?: {
    type: string;
    subtype?: string;
    channel?: string;
    user?: string;
    text?: string;
    ts?: string;
    thread_ts?: string;
    bot_id?: string;
  };
}

/** O que o canal vê quando o agente não responde: nunca o texto da exceção. */
const RESPOSTA_INDISPONIVEL =
  'Desculpe, não consegui responder agora. Tente de novo em alguns minutos.';

/**
 * O bot não tem usuário logado: vai pela porta de serviço do gateway, com o workspace que o time do
 * Slack tem no banco. Os dois caminhos têm teto de tempo próprio.
 */
async function responder(
  supabase: SupabaseClient,
  workspaceId: string,
  agentId: string | null,
  mensagem: string,
): Promise<RespostaDoAgente> {
  const caller = 'slack-events-webhook';
  try {
    if (agentId) return await perguntarAoAgente(supabase, { agentId, workspaceId, caller, mensagem });
    return await lerDoGateway(
      await chamarGatewayComoServico({
        workspaceId,
        caller,
        corpo: {
          model: AI_CHAT_MODEL,
          messages: [{ role: 'user', content: mensagem }],
          max_tokens: 800,
        },
      }),
    );
  } catch (err) {
    console.error('[slack-events-webhook] chamada ao agente falhou:', err);
    return { ok: false, status: 502, erro: 'chamada ao agente falhou' };
  }
}

Deno.serve(handlerComTelemetria('slack-events-webhook', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  const identifier = getRateLimitIdentifier(req);
  const rate = await checkRateLimit(identifier, RATE_LIMITS.light);
  if (!rate.allowed) return createRateLimitResponse(rate, getCorsHeaders(req));
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405);

  const signingSecret = requireEnv('SLACK_SIGNING_SECRET');
  const verification = await verifySlackSignature(req, signingSecret);
  if (!verification.isValid) {
    return errorResponse(req, verification.reason ?? 'Invalid signature', 401);
  }

  let rawEnvelope: unknown;
  try {
    rawEnvelope = JSON.parse(verification.body!);
  } catch {
    return errorResponse(req, 'Invalid JSON', 400);
  }

  // A v1 segue como padrão (é o que o Slack manda hoje); `x-api-version: v2`
  // opta pela versão estrita, que tipa os campos de `event`. O 422 vinha de um
  // corpo montado a mão aqui dentro, idêntico ao do `parseBody` — agora é o helper.
  const versao = req.headers.get('x-api-version') ?? 'v1';
  const contrato =
    SlackEventsWebhookContracts[versao as keyof typeof SlackEventsWebhookContracts];
  if (!contrato) {
    return validationErrorResponse(
      req,
      [
        {
          field: 'x-api-version',
          message: 'Unsupported contract version',
          code: 'invalid_value',
        },
      ],
      { status: 400, code: UNSUPPORTED_VERSION_CODE },
    );
  }
  const slackValidation = contrato.safeParse(rawEnvelope);
  if (!slackValidation.success) {
    return validationErrorResponse(req, formatZodErrors(slackValidation.error));
  }
  const envelope: SlackEventEnvelope = slackValidation.data as SlackEventEnvelope;

  if (envelope.type === 'url_verification') {
    return new Response(envelope.challenge ?? '', {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  if (envelope.type !== 'event_callback' || !envelope.event) {
    return jsonResponse(req, { ok: true, ignored: 'unknown_type' });
  }

  const supabaseUrl = requireEnv('SUPABASE_URL');
  const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Dedupe (best-effort)
  if (envelope.event_id && envelope.team_id) {
    try {
      const dup = await isDuplicateEvent(
        supabaseUrl,
        serviceKey,
        envelope.event_id,
        envelope.event.type,
        envelope.team_id,
      );
      if (dup) return jsonResponse(req, { ok: true, deduped: true });
    } catch (err) {
      console.warn('[slack-events-webhook] dedupe error:', err);
    }
  }

  const ev = envelope.event;

  // Ignora bot messages e subtypes editados
  if (ev.bot_id || ev.subtype === 'bot_message' || ev.subtype === 'message_changed') {
    return jsonResponse(req, { ok: true, ignored: 'bot_or_edit' });
  }
  if (ev.type !== 'app_mention' && ev.type !== 'message') {
    return jsonResponse(req, { ok: true, ignored: `unsupported:${ev.type}` });
  }
  if (ev.type === 'message' && ev.channel && !ev.channel.startsWith('D')) {
    // só DMs no tipo "message" (canais viriam via app_mention)
    return jsonResponse(req, { ok: true, ignored: 'not_dm' });
  }
  if (!ev.text || !ev.channel) {
    return jsonResponse(req, { ok: true, ignored: 'empty' });
  }

  // Descobre workspace pelo team_id
  const { data: wsCfg } = await supabase
    .from('slack_workspace_config')
    .select('workspace_id, bot_user_id')
    .eq('slack_team_id', envelope.team_id!)
    .maybeSingle();

  if (!wsCfg) {
    return jsonResponse(req, { ok: true, ignored: 'unknown_team' });
  }
  if (ev.user && ev.user === wsCfg.bot_user_id) {
    return jsonResponse(req, { ok: true, ignored: 'self' });
  }

  const { data: binding } = await supabase
    .from('slack_bot_bindings')
    .select('default_agent_id, channel_overrides, enabled')
    .eq('workspace_id', wsCfg.workspace_id)
    .maybeSingle();

  if (!binding || !binding.enabled) {
    return jsonResponse(req, { ok: true, ignored: 'bot_disabled' });
  }

  const overrides = (binding.channel_overrides as Record<string, string>) ?? {};
  const agentId = overrides[ev.channel] ?? binding.default_agent_id ?? null;

  // Limpa menção "<@BOTID>" do texto
  const cleanText = ev.text.replace(/<@[A-Z0-9]+>/g, '').trim();
  const reply = await responder(supabase, wsCfg.workspace_id, agentId, cleanText || 'Olá!');

  let falha = reply.ok ? null : reply.erro;
  if (falha) console.error('[slack-events-webhook] agente não respondeu:', falha);
  try {
    const envio = await slackApiCall('chat.postMessage', {
      channel: ev.channel,
      thread_ts: ev.thread_ts ?? ev.ts,
      text: (reply.ok ? reply.resposta : RESPOSTA_INDISPONIVEL).slice(0, 3900),
    });
    if (!envio.ok) falha ??= `slack: ${envio.error ?? 'recusado'}`;
  } catch (err) {
    console.error('[slack-events-webhook] reply failed:', err);
    falha ??= err instanceof Error ? err.message : String(err);
  }

  await supabase.from('audit_events').insert({
    workspace_id: wsCfg.workspace_id,
    event_type: 'slack_integration',
    action: falha ? 'bot_reply_failed' : 'bot_replied',
    resource_type: 'slack_message',
    resource_id: ev.ts ?? null,
    metadata: {
      channel: ev.channel,
      agent_id: agentId,
      event_type: ev.type,
      ...(falha && { error: falha.slice(0, 300) }),
    },
  });

  // Sempre 200: o Slack reentrega em erro, e o evento já foi marcado como recebido.
  return jsonResponse(req, { ok: true, replied: !falha });
}));
