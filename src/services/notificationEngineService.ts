/**
 * Nexus Agents Studio — Notification Engine
 * Multi-channel notification system with templates, delivery tracking,
 * preference management, and batching support.
 */

import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';

// Re-export types from dedicated file
export type {
  NotificationChannel,
  NotificationPriority,
  NotificationStatus,
  NotificationPayload,
  SendNotificationInput,
  NotificationTemplate,
  NotificationPreference,
  NotificationStats,
  NotificationSenderInvokeInput,
  NotificationSenderInvokeResult,
} from './types/notificationTypes';

import type {
  NotificationChannel,
  NotificationPayload,
  NotificationPriority,
  NotificationStatus,
  SendNotificationInput,
  NotificationTemplate,
  NotificationStats,
  NotificationSenderInvokeInput,
  NotificationSenderInvokeResult,
} from './types/notificationTypes';
import { asJson } from '@/lib/supabaseExtended';
import { carimboDoInquilino } from '@/lib/inquilino';
import { buscarEmPaginas } from '@/services/buscarEmPaginas';

/* ------------------------------------------------------------------ */
/*  Template Engine                                                    */
/* ------------------------------------------------------------------ */

export function renderTemplate(template: string, variables: Record<string, unknown>): string {
  return template.replace(/\{\{(\w+(?:\.\w+)*)\}\}/g, (_match, path: string) => {
    const parts = path.split('.');
    let value: unknown = variables;
    for (const part of parts) {
      if (value && typeof value === 'object' && part in (value as Record<string, unknown>)) {
        value = (value as Record<string, unknown>)[part];
      } else {
        return `{{${path}}}`;
      }
    }
    return String(value ?? '');
  });
}

/* ------------------------------------------------------------------ */
/*  Send Notifications                                                 */
/* ------------------------------------------------------------------ */

async function getTemplate(id: string): Promise<NotificationTemplate | null> {
  const { data, error } = await supabaseExternal
    .from('notification_templates')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data as NotificationTemplate | null;
}

export async function sendNotification(input: SendNotificationInput): Promise<NotificationPayload> {
  let subject = input.subject;
  let body = input.body;
  let bodyHtml = input.body_html ?? null;

  if (input.template_id && input.template_vars) {
    const template = await getTemplate(input.template_id);
    if (template) {
      subject = renderTemplate(template.subject_template, input.template_vars);
      body = renderTemplate(template.body_template, input.template_vars);
      if (template.body_html_template)
        bodyHtml = renderTemplate(template.body_html_template, input.template_vars);
    }
  }

  const { data, error } = await supabaseExternal
    .from('notifications')
    .insert({
      ...(await carimboDoInquilino()),
      channel: input.channel,
      priority: input.priority ?? 'normal',
      status: input.scheduled_at ? 'pending' : 'sent',
      recipient_id: input.recipient_id ?? null,
      recipient_address: input.recipient_address,
      subject,
      body,
      body_html: bodyHtml,
      template_id: input.template_id ?? null,
      template_vars: asJson(input.template_vars ?? {}),
      metadata: asJson(input.metadata ?? {}),
      scheduled_at: input.scheduled_at ?? null,
      sent_at: input.scheduled_at ? null : new Date().toISOString(),
      // Etapa 201: a politica de retentativa e do enviador (notification-sender),
      // que grava o numero efetivamente aplicado. Gravar 0/3 aqui produziria
      // "Tentativas: 0/3" em toda notificacao, inclusive nas ja reenviadas.
      source_type: input.source_type ?? 'system',
      source_id: input.source_id ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  return data as unknown as NotificationPayload;
}

export async function sendBulkNotifications(
  inputs: SendNotificationInput[],
): Promise<NotificationPayload[]> {
  const results: NotificationPayload[] = [];
  for (const input of inputs) results.push(await sendNotification(input));
  return results;
}

export async function sendMultiChannel(
  channels: NotificationChannel[],
  baseInput: Omit<SendNotificationInput, 'channel'>,
): Promise<NotificationPayload[]> {
  const results: NotificationPayload[] = [];
  for (const channel of channels) results.push(await sendNotification({ ...baseInput, channel }));
  return results;
}

/* ------------------------------------------------------------------ */
/*  Status Updates                                                     */
/* ------------------------------------------------------------------ */

export async function markDelivered(id: string): Promise<void> {
  const { error } = await supabaseExternal
    .from('notifications')
    .update({ status: 'delivered', delivered_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

export async function markRead(id: string): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('notifications')
    .update({ status: 'read', read_at: new Date().toISOString() })
    .eq('id', id)
    .select('id');
  if (error) throw error;
  // A RLS filtra a linha sem devolver erro: zero linhas = continua não lida.
  if (!data?.length) throw new Error('Notificação não foi marcada como lida');
}

export async function markFailed(id: string, errorMsg: string): Promise<void> {
  const { error } = await supabaseExternal
    .from('notifications')
    .update({ status: 'failed', failed_at: new Date().toISOString(), error: errorMsg })
    .eq('id', id);
  if (error) throw error;
}

export async function cancelNotification(id: string): Promise<void> {
  const { error } = await supabaseExternal
    .from('notifications')
    .update({ status: 'cancelled' })
    .eq('id', id);
  if (error) throw error;
}

/* ------------------------------------------------------------------ */
/*  Query & Listing                                                    */
/* ------------------------------------------------------------------ */

export async function listNotifications(
  filters?: {
    channel?: NotificationChannel;
    status?: NotificationStatus;
    recipient_id?: string;
    priority?: NotificationPriority;
    source_type?: NotificationPayload['source_type'];
  },
  limit: number = 50,
): Promise<NotificationPayload[]> {
  let query = supabaseExternal
    .from('notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (filters?.channel) query = query.eq('channel', filters.channel);
  if (filters?.status) query = query.eq('status', filters.status);
  if (filters?.recipient_id) query = query.eq('recipient_id', filters.recipient_id);
  if (filters?.priority) query = query.eq('priority', filters.priority);
  if (filters?.source_type) query = query.eq('source_type', filters.source_type);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as unknown as NotificationPayload[];
}

/**
 * O `notification-sender` grava a notificação in_app só com `recipient_address`
 * (uuid ou e-mail do membro), sem `recipient_id`. Este é o filtro `or` dessas linhas.
 */
function filtroPorEndereco(userId: string, email?: string): string {
  const aspas = (v: string) => `"${v.replace(/["\\]/g, '\\$&')}"`;
  const porId = `recipient_address.eq.${aspas(userId)}`;
  if (!email) return porId;
  // O remetente digita o e-mail em qualquer caixa: `ilike`, com `_` e `%` literais.
  return `${porId},recipient_address.ilike.${aspas(email.replace(/[\\%_]/g, '\\$&'))}`;
}

export async function getInAppNotifications(
  userId: string,
  unreadOnly: boolean = false,
  email?: string,
): Promise<NotificationPayload[]> {
  const base = () => {
    let query = supabaseExternal
      .from('notifications')
      .select('*')
      .eq('channel', 'in_app')
      .order('created_at', { ascending: false })
      .limit(100);
    if (unreadOnly) query = query.in('status', ['sent', 'delivered']);
    return query;
  };
  const [porId, porEndereco] = await Promise.all([
    base().eq('recipient_id', userId),
    base().is('recipient_id', null).or(filtroPorEndereco(userId, email)),
  ]);
  const error = porId.error ?? porEndereco.error;
  if (error) throw error;
  const linhas = [
    ...(porId.data ?? []),
    ...(porEndereco.data ?? []),
  ] as unknown as NotificationPayload[];
  return [...new Map(linhas.map((n) => [n.id, n])).values()]
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, 100);
}

export async function markAllRead(userId: string, email?: string): Promise<number> {
  const marcar = () =>
    supabaseExternal
      .from('notifications')
      .update({ status: 'read', read_at: new Date().toISOString() })
      .eq('channel', 'in_app')
      .in('status', ['sent', 'delivered']);
  const [porId, porEndereco] = await Promise.all([
    marcar().eq('recipient_id', userId).select('id'),
    marcar().is('recipient_id', null).or(filtroPorEndereco(userId, email)).select('id'),
  ]);
  const error = porId.error ?? porEndereco.error;
  if (error) throw error;
  return new Set([...(porId.data ?? []), ...(porEndereco.data ?? [])].map((n) => n.id)).size;
}

/* ------------------------------------------------------------------ */
/*  Templates                                                          */
/* ------------------------------------------------------------------ */

export async function listTemplates(
  channel?: NotificationChannel,
): Promise<NotificationTemplate[]> {
  let query = supabaseExternal
    .from('notification_templates')
    .select('*')
    .eq('is_active', true)
    .order('name');
  if (channel) query = query.eq('channel', channel);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as unknown as NotificationTemplate[];
}

export async function createTemplate(
  input: Omit<NotificationTemplate, 'id' | 'created_at'>,
): Promise<NotificationTemplate> {
  const { data, error } = await supabaseExternal
    .from('notification_templates')
    .insert({ ...input, ...(await carimboDoInquilino()) })
    .select()
    .single();
  if (error) throw error;
  return data as unknown as NotificationTemplate;
}

/* ------------------------------------------------------------------ */
/*  Stats                                                              */
/* ------------------------------------------------------------------ */

export async function getNotificationStats(): Promise<NotificationStats> {
  const { linhas } = await buscarEmPaginas((de, ate) =>
    supabaseExternal
      .from('notifications')
      .select('channel, priority, status, sent_at, delivered_at')
      .order('id', { ascending: true })
      .range(de, ate),
  );

  const items = linhas as Array<{
    channel: NotificationChannel;
    priority: NotificationPriority;
    status: NotificationStatus;
    sent_at: string | null;
    delivered_at: string | null;
  }>;
  const byChannel = {} as Record<
    NotificationChannel,
    { sent: number; delivered: number; failed: number }
  >;
  const byPriority = {} as Record<NotificationPriority, number>;
  let totalDeliveryTime = 0,
    deliveryCount = 0;

  const sent = items.filter((i) => i.status !== 'pending' && i.status !== 'cancelled');
  const delivered = items.filter((i) => ['delivered', 'read'].includes(i.status));
  const failed = items.filter((i) => i.status === 'failed');
  const read = items.filter((i) => i.status === 'read');

  for (const item of items) {
    if (!byChannel[item.channel]) byChannel[item.channel] = { sent: 0, delivered: 0, failed: 0 };
    if (item.status !== 'pending' && item.status !== 'cancelled') byChannel[item.channel].sent++;
    if (['delivered', 'read'].includes(item.status)) byChannel[item.channel].delivered++;
    if (item.status === 'failed') byChannel[item.channel].failed++;
    byPriority[item.priority] = (byPriority[item.priority] ?? 0) + 1;
    if (item.sent_at && item.delivered_at) {
      totalDeliveryTime += new Date(item.delivered_at).getTime() - new Date(item.sent_at).getTime();
      deliveryCount++;
    }
  }

  return {
    total_sent: sent.length,
    total_delivered: delivered.length,
    total_failed: failed.length,
    total_read: read.length,
    delivery_rate: sent.length > 0 ? (delivered.length / sent.length) * 100 : 0,
    read_rate: delivered.length > 0 ? (read.length / delivered.length) * 100 : 0,
    by_channel: byChannel,
    by_priority: byPriority,
    avg_delivery_time_ms: deliveryCount > 0 ? totalDeliveryTime / deliveryCount : 0,
  };
}

/* ------------------------------------------------------------------ */
/*  Preset Templates                                                   */
/* ------------------------------------------------------------------ */

export { NOTIFICATION_PRESETS } from './presets/notificationPresets';

/* ------------------------------------------------------------------ */
/*  Edge Function Invoker                                              */
/* ------------------------------------------------------------------ */

export async function sendNotificationViaEF(
  input: NotificationSenderInvokeInput,
): Promise<NotificationSenderInvokeResult> {
  if (!input.channel || !input.recipient) throw new Error('channel and recipient are required');
  if (!input.message && !input.template_id) throw new Error('message or template_id is required');

  const { data, error } = await supabaseExternal.functions.invoke('notification-sender', {
    body: {
      channel: input.channel,
      recipient: input.recipient,
      subject: input.subject ?? '',
      message: input.message,
      template_id: input.template_id,
      template_vars: input.template_vars ?? {},
      priority: input.priority ?? 'normal',
      metadata: input.metadata ?? { source: 'frontend-test' },
    },
  });

  if (error) {
    logger.error('notification-sender invoke failed', {
      channel: input.channel,
      error: error.message,
    });
    throw new Error(error.message);
  }
  return (data as NotificationSenderInvokeResult) ?? { ok: false };
}

/** Reenvia uma notificação que falhou; o servidor confere o limite e usa o texto gravado. */
export async function reenviarNotificacao(n: NotificationPayload): Promise<void> {
  const { data, error } = await supabaseExternal.functions.invoke('notification-sender', {
    body: {
      channel: n.channel,
      recipient: n.recipient_address,
      message: n.body,
      retry_of: n.id,
    },
  });
  if (error) {
    // O motivo (limite de reenvios, canal sem credencial) vem no corpo da resposta.
    const corpo = (await (error as { context?: Response }).context?.json?.().catch(() => null)) as {
      error?: unknown;
    } | null;
    throw new Error(typeof corpo?.error === 'string' ? corpo.error : error.message);
  }
  if (!data?.success) throw new Error(data?.error ?? 'A notificação não foi reenviada');
}
