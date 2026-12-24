/**
 * Entregas que falharam — as duas filas de falha que o schema declara e que
 * nenhuma tela mostrava (medido em 17/12/2026).
 *
 * - `slack_dispatch_dlq`: dead letter queue do envio ao Slack. Alerta que não
 *   chegou fica parado aqui com `attempts`, `error` e `next_retry_at`. Sem tela,
 *   a falha de notificação é invisível justamente quando mais importa.
 * - `webhook_delivery_logs`: histórico de entrega de webhook de saída, com
 *   `status_code`, `duration_ms` e `error_message`.
 *
 * As duas são escopadas por `workspace_id` e dependem de RLS; a leitura é
 * paginada porque registro de entrega cresce sem teto.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import {
  classificarErro,
  type DisponibilidadeObjeto,
} from '@/lib/postgrestAvailability';

/** Teto por página. Registro operacional: nunca varrer a tabela inteira. */
export const PAGINA = 50;

export interface LeituraTabela<T> {
  objeto: string;
  disponibilidade: DisponibilidadeObjeto;
  linhas: T[];
}

export interface ItemDlqSlack {
  id: string;
  alert_id: string | null;
  attempts: number;
  error: string | null;
  next_retry_at: string;
  resolved_at: string | null;
  created_at: string | null;
}

export interface EntregaWebhook {
  id: string;
  webhook_endpoint_id: string | null;
  event: string | null;
  status: string | null;
  status_code: number | null;
  attempts: number;
  duration_ms: number | null;
  error_message: string | null;
  delivered_at: string | null;
  created_at: string | null;
}

/**
 * Itens parados na DLQ do Slack.
 *
 * @param apenasPendentes quando `true`, esconde o que já foi resolvido.
 */
export async function listarDlqSlack(
  workspaceId: string,
  apenasPendentes = true,
): Promise<LeituraTabela<ItemDlqSlack>> {
  const objeto = 'slack_dispatch_dlq';
  let q = supabaseExternal
    .from(objeto)
    .select('id, alert_id, attempts, error, next_retry_at, resolved_at, created_at')
    .eq('workspace_id', workspaceId)
    .order('next_retry_at', { ascending: true })
    .limit(PAGINA);
  if (apenasPendentes) q = q.is('resolved_at', null);

  const { data, error } = await q;

  const disponibilidade = classificarErro(error);
  if (disponibilidade === null) throw error;
  if (disponibilidade !== 'ok') return { objeto, disponibilidade, linhas: [] };
  return { objeto, disponibilidade: 'ok', linhas: (data ?? []) as ItemDlqSlack[] };
}

/**
 * Marca um item da DLQ como resolvido. Não reenvia: o reenvio é do worker, que
 * lê pelo `next_retry_at`. Aqui o operador só tira da fila o que não deve voltar.
 */
export async function resolverItemDlq(id: string): Promise<void> {
  const { error } = await supabaseExternal
    .from('slack_dispatch_dlq')
    .update({ resolved_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

/**
 * Histórico de entrega de webhook.
 *
 * @param apenasFalhas quando `true`, traz só o que não entregou.
 */
export async function listarEntregasWebhook(
  workspaceId: string,
  apenasFalhas = false,
): Promise<LeituraTabela<EntregaWebhook>> {
  const objeto = 'webhook_delivery_logs';
  let q = supabaseExternal
    .from(objeto)
    .select(
      'id, webhook_endpoint_id, event, status, status_code, attempts, duration_ms, error_message, delivered_at, created_at',
    )
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false })
    .limit(PAGINA);
  if (apenasFalhas) q = q.is('delivered_at', null);

  const { data, error } = await q;

  const disponibilidade = classificarErro(error);
  if (disponibilidade === null) throw error;
  if (disponibilidade !== 'ok') return { objeto, disponibilidade, linhas: [] };
  return { objeto, disponibilidade: 'ok', linhas: (data ?? []) as EntregaWebhook[] };
}

/** Classificação de uma entrega para a tela colorir sem repetir regra. */
export type SituacaoEntrega = 'entregue' | 'falhou' | 'em_retentativa';

export function situacaoEntrega(e: EntregaWebhook): SituacaoEntrega {
  if (e.delivered_at) return 'entregue';
  if (e.status_code !== null && e.status_code >= 200 && e.status_code < 300) return 'entregue';
  if (e.attempts > 1) return 'em_retentativa';
  return 'falhou';
}
