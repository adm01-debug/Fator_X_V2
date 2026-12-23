/**
 * Eventos de negócio do CRM nativo — substituto do webhook do Bitrix24.
 *
 * O CRM (crm_deals / crm_contacts / crm_companies) é o dono do dado e passa a
 * ser também a fonte dos eventos que alimentam o roteamento de agentes
 * (`agent_routing_config.source = 'crm'`). O Bitrix24 era o emissor anterior;
 * não há credencial nem registro espelhado em produção.
 *
 * `emitCrmEvent` é disparo-e-esquece: a falha do despacho nunca pode derrubar a
 * gravação do registro de negócio. O erro fica no log e o evento pode ser
 * reemitido pelo painel.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { getWorkspaceId } from '@/lib/agentService';
import { logger } from '@/lib/logger';

export const CRM_EVENT_TYPES = [
  {
    id: 'deal.created',
    label: 'Negócio criado',
    description: 'Um negócio novo entra no funil',
  },
  {
    id: 'deal.updated',
    label: 'Negócio atualizado',
    description: 'Título, valor, previsão ou responsável alterados',
  },
  {
    id: 'deal.stage_changed',
    label: 'Negócio mudou de estágio',
    description: 'O negócio avançou ou voltou de coluna no funil',
  },
  { id: 'deal.won', label: 'Negócio ganho', description: 'O negócio foi marcado como ganho' },
  { id: 'deal.lost', label: 'Negócio perdido', description: 'O negócio foi marcado como perdido' },
  { id: 'contact.created', label: 'Contato criado', description: 'Um contato novo foi cadastrado' },
  {
    id: 'contact.updated',
    label: 'Contato atualizado',
    description: 'Dados de um contato existente foram alterados',
  },
  { id: 'company.created', label: 'Empresa criada', description: 'Uma empresa nova foi cadastrada' },
] as const;

export type CrmEventType = (typeof CRM_EVENT_TYPES)[number]['id'];

export type CrmEntityType = 'deal' | 'contact' | 'company';

export interface CrmEventInput {
  event_type: CrmEventType;
  entity_type: CrmEntityType;
  entity_id?: string | null;
  dedupe_key?: string;
  payload?: Record<string, unknown>;
}

export interface CrmRouteRow {
  id: string;
  workspace_id: string;
  source: string;
  event_type: string;
  agent_id: string | null;
  is_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface CrmEventRow {
  id: string;
  workspace_id: string;
  event_type: string;
  entity_type: string;
  entity_id: string | null;
  payload: Record<string, unknown>;
  routed_agent_id: string | null;
  routing_status: 'pending' | 'routed' | 'no_route' | 'failed';
  routing_error: string | null;
  trace_id: string | null;
  received_at: string;
  processed_at: string | null;
}

<<<<<<< HEAD
/**
 * Despacha um evento do CRM nativo para a edge `crm-event-dispatch`.
 * Nunca lança: a gravação do registro de negócio é mais importante que a
 * automação que reage a ele.
 */
export async function emitCrmEvent(input: CrmEventInput): Promise<void> {
=======
export type CrmEventDispatchResult =
  | { ok: true }
  | { ok: false; error: string };

/**
 * Despacha um evento do CRM nativo para a edge `crm-event-dispatch`.
 * Nunca lança: a gravação do registro de negócio é mais importante que a
 * automação que reage a ele. A falha volta no retorno para que o chamador
 * possa reemitir ou avisar a UI — não vira sucesso silencioso.
 */
export async function emitCrmEvent(input: CrmEventInput): Promise<CrmEventDispatchResult> {
>>>>>>> origin/main
  try {
    const workspace_id = await getWorkspaceId();
    const { error } = await supabaseExternal.functions.invoke('crm-event-dispatch', {
      body: { workspace_id, ...input, payload: input.payload ?? {} },
    });
<<<<<<< HEAD
    // Disparo-e-esqueca deliberado: a falha do despacho e registrada e nunca
    // pode derrubar a gravacao do registro de negocio que o originou.
    // GUARD: best-effort por desenho (ver docstring emitCrmEvent).
    if (error) {
      logger.warn('emitCrmEvent failed', { error: error.message, event: input.event_type });
    }
  } catch (err) {
    logger.warn('emitCrmEvent threw', {
      error: err instanceof Error ? err.message : String(err),
      event: input.event_type,
    });
=======
    if (error) {
      logger.warn('emitCrmEvent failed', { error: error.message, event: input.event_type });
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.warn('emitCrmEvent threw', { error: message, event: input.event_type });
    return { ok: false, error: message };
>>>>>>> origin/main
  }
}

// ═══ Configuração de rotas (agent_routing_config, source='crm') ═══

export async function listCrmEventRoutes(): Promise<CrmRouteRow[]> {
  const wsId = await getWorkspaceId();
  const { data, error } = await supabaseExternal
    .from('agent_routing_config')
    .select('*')
    .eq('workspace_id', wsId)
    .eq('source', 'crm')
    .order('event_type', { ascending: true })
    .limit(200);
  if (error) {
    logger.error('listCrmEventRoutes failed', { error: error.message });
    throw error;
  }
  return (data ?? []) as unknown as CrmRouteRow[];
}

export async function upsertCrmEventRoute(
  eventType: CrmEventType,
  agentId: string,
  isEnabled: boolean = true,
): Promise<void> {
  const wsId = await getWorkspaceId();
  const { error } = await supabaseExternal.from('agent_routing_config').upsert(
    {
      workspace_id: wsId,
      source: 'crm',
      event_type: eventType,
      agent_id: agentId,
      is_enabled: isEnabled,
    },
    { onConflict: 'workspace_id,source,event_type' },
  );
  if (error) {
    logger.error('upsertCrmEventRoute failed', { error: error.message, eventType });
    throw error;
  }
}

export async function toggleCrmEventRoute(id: string, isEnabled: boolean): Promise<void> {
  const { error } = await supabaseExternal
    .from('agent_routing_config')
    .update({ is_enabled: isEnabled })
    .eq('id', id);
  if (error) {
    logger.error('toggleCrmEventRoute failed', { error: error.message });
    throw error;
  }
}

export async function deleteCrmEventRoute(id: string): Promise<void> {
  const { error } = await supabaseExternal.from('agent_routing_config').delete().eq('id', id);
  if (error) {
    logger.error('deleteCrmEventRoute failed', { error: error.message });
    throw error;
  }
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
  return (data ?? []) as unknown as CrmEventRow[];
}
