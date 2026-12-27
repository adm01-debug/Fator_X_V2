import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  handleCorsPreflight,
  getCorsHeaders,
  getRateLimitIdentifier,
  checkRateLimit,
  createRateLimitResponse,
  RATE_LIMITS,
  authenticateRequest,
  parseBody,
} from '../_shared/mod.ts';
import { NotificationSenderContracts } from '../_shared/contracts.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

serve(
  handlerComTelemetria('notification-sender', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);
    const corsHeaders = getCorsHeaders(req);

    // Só usuário autenticado e membro de um workspace. A service_role não tem workspace,
    // e o `cron-executor` a repassa com o corpo escrito pelo usuário.
    const auth = await authenticateRequest(req, { requireWorkspace: true });
    if (auth.error) return auth.error;
    const { user, supabaseAdmin: supabase, workspaceId } = auth;

    const identifier = getRateLimitIdentifier(req, user.id);
    const rateCheck = checkRateLimit(identifier, RATE_LIMITS.standard);
    if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, corsHeaders);

    try {
      // Antes: 400 com `{ error: 'Payload inválido', details: <flatten() do zod> }`.
      // A politica de retentativa (`max_retries`/`retry_count`, etapa 201) segue no
      // contrato, campo a campo, na v1.
      const { data: parsedIn, error: validationError } = await parseBody(
        req,
        NotificationSenderContracts,
        { defaultVersion: 'v1' },
      );
      if (validationError) return validationError;
      const {
        channel,
        recipient,
        subject,
        message,
        template_id,
        template_vars,
        priority,
        metadata,
        max_retries,
        retry_count,
      } = parsedIn!;

      // Etapa 201: o numero aplicado pelo enviador e o numero gravado na linha.
      // Antes do envio: recusar depois deixava a mensagem sair e respondia 422.
      if (max_retries !== undefined && retry_count !== undefined && retry_count > max_retries) {
        return new Response(
          JSON.stringify({ error: 'retry_count excede max_retries', code: 'RETRY_EXHAUSTED' }),
          { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Resolve template
      let finalSubject = subject ?? '';
      let finalMessage = message ?? '';

      if (template_id) {
        const { data: tpl, error: tplError } = await supabase
          .from('notification_templates')
          .select('*')
          .eq('id', template_id)
          .eq('workspace_id', workspaceId)
          .maybeSingle();
        if (tplError) throw tplError;
        if (!tpl) {
          return new Response(
            JSON.stringify({ error: 'Modelo não encontrado', code: 'TEMPLATE_NOT_FOUND' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
        const vars = template_vars ?? {};
        // As duas colunas aceitam nulo (WhatsApp e Slack não usam assunto).
        finalSubject = renderTemplate(tpl.subject_template ?? '', vars) || finalSubject;
        finalMessage = renderTemplate(tpl.body_template ?? '', vars) || finalMessage;
        if (!finalMessage.trim()) {
          return new Response(
            JSON.stringify({ error: 'Modelo sem texto para enviar', code: 'TEMPLATE_EMPTY' }),
            { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
      }

      // O sino lê por `recipient_id`: sem ele o aviso interno não aparece para ninguém.
      const recipientUserId =
        channel === 'in_app' ? await inAppUserId(supabase, recipient, workspaceId!) : null;
      const allowedRecipient =
        channel === 'in_app'
          ? recipientUserId !== null
          : (channel === 'email' && recipient === user.email) ||
            (await isWorkspaceRecipient(supabase, channel, recipient, workspaceId!));
      if (!allowedRecipient) {
        return new Response(
          JSON.stringify({
            error: 'Destinatário não cadastrado neste workspace',
            code: 'RECIPIENT_NOT_ALLOWED',
          }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Send via channel
      // Todos os ramos do `switch` atribuem; o inicial era escrita sempre sobrescrita.
      let sendResult: { success: boolean; error?: string };

      switch (channel) {
        case 'email':
          sendResult = await sendEmail(finalSubject, finalMessage, recipient);
          break;
        case 'whatsapp':
          sendResult = await sendWhatsApp(finalMessage, recipient);
          break;
        case 'slack':
          sendResult = await sendSlack(finalMessage, recipient);
          break;
        case 'in_app':
          sendResult = { success: true };
          break;
        case 'webhook':
          sendResult = await sendWebhook(finalMessage, recipient, metadata);
          break;
        default:
          // O contrato já recusa `push` e `sms`; canal novo sem envio aqui é falha, nunca sucesso.
          sendResult = {
            success: false,
            error: `Canal ${channel} ainda não tem envio configurado`,
          };
      }

      // Record notification (o enviador insere a linha e grava a politica de
      // retentativa usada — antes gravava 0/3 fixo e o numero exibido era falso).
      const { data: notification, error: insertError } = await supabase
        .from('notifications')
        .insert({
          // O aviso interno é de quem recebe: a policy só deixa o dono da linha marcar como lida.
          user_id: recipientUserId ?? user.id,
          recipient_id: recipientUserId,
          workspace_id: workspaceId,
          channel,
          priority: priority ?? 'normal',
          status: sendResult.success ? 'sent' : 'failed',
          recipient_address: recipient,
          subject: finalSubject,
          body: finalMessage,
          template_id: template_id ?? null,
          template_vars: template_vars ?? {},
          metadata: metadata ?? {},
          sent_at: sendResult.success ? new Date().toISOString() : null,
          failed_at: !sendResult.success ? new Date().toISOString() : null,
          error: sendResult.error ?? null,
          source_type: 'system',
          max_retries: max_retries ?? 3,
          retry_count: retry_count ?? 0,
        })
        .select()
        .single();

      if (insertError) throw insertError;

      return new Response(
        JSON.stringify({
          success: sendResult.success,
          // Nome que `NotificationSenderInvokeResult` declara no front.
          ok: sendResult.success,
          notification_id: notification?.id,
          channel,
          error: sendResult.error,
        }),
        {
          status: sendResult.success ? 200 : 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      );
    } catch (error) {
      console.error('notification-sender error:', error);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }),
);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * E-mail, WhatsApp e Slack saem com a credencial da plataforma, então o destino tem
 * de estar cadastrado no workspace. `webhook` fica de fora: não há cadastro de
 * destinos de saída por workspace, e a URL segue validada por `isValidWebhookUrl`.
 */
async function isWorkspaceRecipient(
  db: SupabaseClient,
  channel: string,
  recipient: string,
  workspaceId: string,
): Promise<boolean> {
  // Sem `ilike`: `%` e `_` no destinatário casariam com o cadastro de outra pessoa.
  const emails = [recipient, recipient.toLowerCase()];
  // Um `.from('<tabela>')` literal por tabela: é o que a matriz edge × tabela lê.
  const found = async (query: PromiseLike<{ data: unknown[] | null; error: unknown }>) => {
    const { data, error } = await query;
    if (error) throw error;
    return !!data?.length;
  };
  const member = (column: string, values: string[]) =>
    found(
      db
        .from('workspace_members')
        .select('id')
        .eq('workspace_id', workspaceId)
        .in(column, values)
        .limit(1),
    );
  const contact = (column: string, values: string[]) =>
    found(
      db
        .from('crm_contacts')
        .select('id')
        .eq('workspace_id', workspaceId)
        .is('deleted_at', null)
        .in(column, values)
        .limit(1),
    );

  switch (channel) {
    case 'email':
      return (await member('email', emails)) || (await contact('email', emails));
    case 'whatsapp':
      return contact('phone', [recipient]);
    case 'slack':
      return (
        (await found(
          db
            .from('slack_channel_routes')
            .select('id')
            .eq('workspace_id', workspaceId)
            .eq('channel_id', recipient)
            .limit(1),
        )) ||
        (await found(
          db
            .from('slack_agent_notifications')
            .select('id')
            .eq('workspace_id', workspaceId)
            .eq('channel_id', recipient)
            .limit(1),
        ))
      );
    default:
      return true;
  }
}

/** Usuário que recebe o aviso interno, por id ou e-mail; `null` se não é do workspace. */
async function inAppUserId(
  db: SupabaseClient,
  recipient: string,
  workspaceId: string,
): Promise<string | null> {
  const porId = UUID_PATTERN.test(recipient);
  const { data, error } = await db
    .from('workspace_members')
    .select('user_id')
    .eq('workspace_id', workspaceId)
    .in(porId ? 'user_id' : 'email', porId ? [recipient] : [recipient, recipient.toLowerCase()])
    .limit(1);
  if (error) throw error;
  return (data?.[0] as { user_id?: string | null } | undefined)?.user_id ?? null;
}

function renderTemplate(template: string, vars: Record<string, unknown>): string {
  return template.replace(/\{\{(\w+(?:\.\w+)*)\}\}/g, (_match, path: string) => {
    const parts = path.split('.');
    let value: unknown = vars;
    for (const p of parts) {
      if (value && typeof value === 'object' && p in (value as Record<string, unknown>)) {
        value = (value as Record<string, unknown>)[p];
      } else {
        // Etapa 201: variavel ausente nao pode vazar "{{var}}" para o texto
        // final que o usuario le; vira string vazia.
        return '';
      }
    }
    return String(value ?? '');
  });
}

async function sendEmail(
  subject: string,
  body: string,
  to: string,
): Promise<{ success: boolean; error?: string }> {
  // Resend (domínio promobrindes.com.br verificado). Remetente sobrescrevível por EMAIL_FROM.
  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey) return { success: false, error: 'Email API not configured' };
  const from = Deno.env.get('EMAIL_FROM') || 'Fator X <noreply@promobrindes.com.br>';

  try {
    const { withRetry, fetchWithTimeout } = await import('../_shared/retry.ts');
    const resp = await withRetry(
      () =>
        fetchWithTimeout('https://api.resend.com/emails', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({ from, to: [to], subject: subject || 'Notificação', text: body }),
          timeoutMs: 15_000,
        }),
      { attempts: 2, baseMs: 400, capMs: 3_000 },
    );
    if (!resp.ok) return { success: false, error: `Email API returned ${resp.status}` };
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Email send failed' };
  }
}

async function sendWhatsApp(
  message: string,
  to: string,
): Promise<{ success: boolean; error?: string }> {
  const apiUrl = Deno.env.get('WHATSAPP_API_URL');
  const apiKey = Deno.env.get('WHATSAPP_API_KEY');
  const instance = Deno.env.get('WHATSAPP_INSTANCE');

  if (!apiUrl || !apiKey) {
    return { success: false, error: 'WhatsApp API not configured' };
  }

  try {
    const { withRetry, fetchWithTimeout } = await import('../_shared/retry.ts');
    const resp = await withRetry(
      () =>
        fetchWithTimeout(`${apiUrl}/message/sendText/${instance}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: apiKey },
          body: JSON.stringify({ number: to, text: message }),
          timeoutMs: 15_000,
        }),
      { attempts: 2, baseMs: 400, capMs: 3_000 },
    );
    if (!resp.ok) return { success: false, error: `WhatsApp API returned ${resp.status}` };
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'WhatsApp send failed' };
  }
}

async function sendSlack(
  message: string,
  channel: string,
): Promise<{ success: boolean; error?: string }> {
  const token = Deno.env.get('SLACK_BOT_TOKEN');
  if (!token) return { success: false, error: 'Slack token not configured' };

  try {
    const { withRetry, fetchWithTimeout } = await import('../_shared/retry.ts');
    const resp = await withRetry(
      () =>
        fetchWithTimeout('https://slack.com/api/chat.postMessage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ channel, text: message }),
          timeoutMs: 10_000,
        }),
      { attempts: 3, baseMs: 300, capMs: 3_000 },
    );
    const data = await resp.json();
    if (!data.ok) return { success: false, error: data.error ?? 'Slack send failed' };
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Slack send failed' };
  }
}

// Private IP ranges and link-local addresses that must never be reached (SSRF prevention)
const PRIVATE_IP_PATTERN =
  /^(https?:\/\/)(localhost|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|169\.254\.|::1|fc00:|fe80:)/i;

function isValidWebhookUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    if (PRIVATE_IP_PATTERN.test(raw)) return false;
    // Reject bare IP addresses (allows only hostnames)
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(u.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

async function sendWebhook(
  message: string,
  url: string,
  metadata?: Record<string, unknown>,
): Promise<{ success: boolean; error?: string }> {
  if (!isValidWebhookUrl(url)) {
    return { success: false, error: 'Invalid or disallowed webhook URL' };
  }
  try {
    const { withRetry, fetchWithTimeout } = await import('../_shared/retry.ts');
    const resp = await withRetry(
      () =>
        fetchWithTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message, ...metadata }),
          timeoutMs: 15_000,
        }),
      { attempts: 3, baseMs: 300, capMs: 4_000 },
    );
    if (!resp.ok) return { success: false, error: `Webhook returned ${resp.status}` };
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Webhook failed' };
  }
}
