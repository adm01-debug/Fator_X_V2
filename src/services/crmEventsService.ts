/**
 * CRM Events Service — trilha de auditoria dos eventos de negócio do CRM nativo.
 *
 * O CRM nativo (crm_deals/crm_contacts/crm_companies) emite os mesmos eventos de
 * negócio que o webhook do Bitrix24 emitia, pela edge `crm-event-dispatch`, que
 * resolve a rota em `agent_routing_config` (source='crm') e grava a decisão em
 * `crm_events`. Este serviço lê essa trilha para o painel de roteamento.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';
import { getWorkspaceId } from '@/lib/agentService';

/** Tipos de evento aceitos por `crm-event-dispatch`. */
export const CRM_EVENT_TYPES = [
  { id: 'deal.created', label: 'Novo negócio', description: 'Um negócio foi criado no CRM' },
  { id: 'deal.updated', label: 'Negócio atualizado', description: 'Qualquer campo de um negócio mudou' },
  { id: 'deal.stage_changed', label: 'Negócio mudou de estágio', description: 'O negócio avançou ou voltou de estágio' },
  { id: 'deal.won', label: 'Negócio ganho', description: 'O negócio foi marcado como ganho' },
  { id: 'deal.lost', label: 'Negócio perdido', description: 'O negócio foi marcado como perdido' },
  { id: 'contact.created', label: 'Novo contato', description: 'Um contato foi criado no CRM' },
  { id: 'contact.updated', label: 'Contato atualizado', description: 'Um contato existente foi atualizado' },
  { id: 'company.created', label: 'Nova empresa', description: 'Uma empresa foi criada no CRM' },
] as const;

export type CrmEventType = (typeof CRM_EVENT_TYPES)[number]['id'];

export interface CrmEventRow {
  id: string;
  workspace_id: string;
  event_type: string;
  entity_type: string;
  entity_id: string | null;
  routing_status: 'pending' | 'routed' | 'no_route' | 'failed';
  routed_agent_id: string | null;
  routing_error: string | null;
  trace_id: string | null;
  received_at: string;
  processed_at: string | null;
}

export async function listRecentCrmEvents(limit: number = 50): Promise<CrmEventRow[]> {
  const wsId = await getWorkspaceId();
  const { data, error } = await supabaseExternal
    .from('crm_events')
    .select('*')
    .eq('workspace_id', wsId)
    .order('received_at', { ascending: false })
    .limit(limit);
  if (error) {
    logger.error('listRecentCrmEvents failed', { error: error.message });
    throw error;
  }
  return (data ?? []) as CrmEventRow[];
}
