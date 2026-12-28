/**
 * CRM Service — Núcleo de Sales Automation (Fase 1).
 *
 * Modelo canônico próprio (crm_*), dono do dado: `external_ref` é só o
 * vínculo histórico com registros que vieram de fora (ex.: Bitrix24). Todo
 * acesso passa por `fromTable()` (banco de dados externo), respeitando a
 * fronteira dual-client travada em architecture-dual-client.test.ts.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { getWorkspaceId } from '@/lib/agentService';
import { logger } from '@/lib/logger';
import { asJson } from '@/lib/supabaseExtended';
import { carimboDoInquilino } from '@/lib/inquilino';
import { buscarEmPaginas } from '@/services/buscarEmPaginas';
import { emitCrmEvent } from '@/services/crmEventDispatch';

// ═══ Tipos de domínio ═══

export type DealStatus = 'open' | 'won' | 'lost';

export type CompanySizeBand = 'micro' | 'small' | 'medium' | 'large' | 'enterprise';

export type ActivityType =
  'note' | 'email' | 'call' | 'message' | 'stage_change' | 'task' | 'system';

export interface CrmCompany {
  id: string;
  workspace_id: string;
  name: string;
  domain: string | null;
  industry: string | null;
  size_band: CompanySizeBand | null;
  country: string | null;
  icp_score: number | null;
  enrichment_json: Record<string, unknown>;
  external_ref: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CrmContact {
  id: string;
  workspace_id: string;
  company_id: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  opted_out: boolean;
  enrichment_json: Record<string, unknown>;
  external_ref: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CrmPipeline {
  id: string;
  workspace_id: string;
  name: string;
  is_default: boolean;
  external_ref: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CrmStage {
  id: string;
  workspace_id: string;
  pipeline_id: string;
  name: string;
  position: number;
  win_probability: number;
  is_won: boolean;
  is_lost: boolean;
  external_ref: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CrmDeal {
  id: string;
  workspace_id: string;
  pipeline_id: string | null;
  stage_id: string | null;
  company_id: string | null;
  contact_id: string | null;
  title: string;
  amount: number;
  currency: string;
  owner_id: string | null;
  status: DealStatus;
  lead_score: number | null;
  score_breakdown: Record<string, unknown> | null;
  /** Decomposição explicável do lead score (Fase 2 — ICP). */
  score_reason: Record<string, unknown> | null;
  icp_profile_id: string | null;
  scored_at: string | null;

  expected_close_at: string | null;
  closed_at: string | null;
  last_activity_at: string | null;
  external_ref: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CrmActivity {
  id: string;
  workspace_id: string;
  deal_id: string | null;
  contact_id: string | null;
  company_id: string | null;
  activity_type: ActivityType;
  source: string;
  body: string | null;
  metadata: Record<string, unknown>;
  actor_id: string | null;
  trace_id: string | null;
  occurred_at: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface DealFilters {
  status?: DealStatus | 'all';
  stageId?: string;
  search?: string;
  limit?: number;
}

/**
 * O Postgres devolve NUMERIC como string via PostgREST. Converter aqui evita
 * concatenação silenciosa ("1000" + "500" = "1000500") nos somatórios da UI.
 */
function toNumber(value: unknown): number {
  if (value === null || value === undefined || value === '') return 0;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeDeal(row: Record<string, unknown>): CrmDeal {
  return {
    ...(row as unknown as CrmDeal),
    amount: toNumber(row.amount),
    lead_score: toNullableNumber(row.lead_score),
  };
}

function normalizeStage(row: Record<string, unknown>): CrmStage {
  return {
    ...(row as unknown as CrmStage),
    win_probability: toNumber(row.win_probability),
    position: toNumber(row.position),
  };
}

function normalizeCompany(row: Record<string, unknown>): CrmCompany {
  return {
    ...(row as unknown as CrmCompany),
    icp_score: toNullableNumber(row.icp_score),
  };
}

/**
 * A RLS filtra a linha de UPDATE sem devolver erro: zero linha afetada é recusa, não sucesso.
 * Quem chama encadeia `.select('id')`.
 */
export function exigirLinhaGravada(linhas: unknown[] | null, acao: string): void {
  if (!linhas?.length) throw new Error(`Registro não encontrado ou sem permissão para ${acao}`);
}

// ═══ Deals ═══

export async function listDeals(filters: DealFilters = {}): Promise<CrmDeal[]> {
  const wsId = await getWorkspaceId();
  let query = supabaseExternal
    .from('crm_deals')
    .select('*')
    .eq('workspace_id', wsId)
    .is('deleted_at', null)
    .order('updated_at', { ascending: false })
    .limit(filters.limit ?? 200);

  if (filters.status && filters.status !== 'all') query = query.eq('status', filters.status);
  if (filters.stageId) query = query.eq('stage_id', filters.stageId);
  if (filters.search) query = query.ilike('title', `%${filters.search}%`);

  const { data, error } = await query;
  if (error) {
    logger.error('listDeals failed', { error: error.message });
    throw error;
  }
  return (data ?? []).map((r) => normalizeDeal(r as Record<string, unknown>));
}

export type DealDoResumo = Pick<CrmDeal, 'amount' | 'status' | 'stage_id'>;

/**
 * Todos os negócios que casam com o filtro, só com as colunas do resumo. `listDeals` corta em
 * 200 para a tela; somar aquele recorte mostraria um funil menor do que o real.
 */
export async function listDealsForSummary(
  filters: Pick<DealFilters, 'status' | 'search'> = {},
): Promise<DealDoResumo[]> {
  const wsId = await getWorkspaceId();
  const { linhas } = await buscarEmPaginas((de, ate) => {
    let query = supabaseExternal
      .from('crm_deals')
      .select('amount, status, stage_id')
      .eq('workspace_id', wsId)
      .is('deleted_at', null)
      .order('id', { ascending: true })
      .range(de, ate);
    if (filters.status && filters.status !== 'all') query = query.eq('status', filters.status);
    if (filters.search) query = query.ilike('title', `%${filters.search}%`);
    return query;
  });
  return linhas.map((r) => ({
    amount: toNumber(r.amount),
    status: r.status as DealStatus,
    stage_id: r.stage_id,
  }));
}

export async function getDeal(id: string): Promise<CrmDeal | null> {
  const { data, error } = await supabaseExternal
    .from('crm_deals')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) {
    logger.error('getDeal failed', { error: error.message });
    throw error;
  }
  return data ? normalizeDeal(data as Record<string, unknown>) : null;
}

export async function createDeal(
  input: Pick<CrmDeal, 'title'> & Partial<Omit<CrmDeal, 'id' | 'workspace_id'>>,
): Promise<CrmDeal> {
  const carimbo = await carimboDoInquilino();
  const { data, error } = await supabaseExternal
    .from('crm_deals')
    .insert(asJson({ ...input, ...carimbo }))
    .select('*')
    .maybeSingle();
  if (error || !data) {
    logger.error('createDeal failed', { error: error?.message });
    throw error ?? new Error('Falha ao criar negócio');
  }
  const created = normalizeDeal(data as Record<string, unknown>);
  void emitCrmEvent({
    event_type: 'deal.created',
    entity_type: 'deal',
    entity_id: created.id,
    payload: {
      title: created.title,
      stage_id: created.stage_id,
      pipeline_id: created.pipeline_id,
      amount: created.amount,
      currency: created.currency,
    },
  });
  return created;
}

export async function updateDeal(id: string, patch: Partial<CrmDeal>): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('crm_deals')
    .update(asJson(patch))
    .eq('id', id)
    .select('id');
  if (error) {
    logger.error('updateDeal failed', { error: error.message });
    throw error;
  }
  exigirLinhaGravada(data, 'alterar este negócio');
  const changed = Object.keys(patch);
  void emitCrmEvent({
    event_type: 'deal.updated',
    entity_type: 'deal',
    entity_id: id,
    payload: { changed_fields: changed, ...patch },
  });
  if (patch.status === 'won' || patch.status === 'lost') {
    void emitCrmEvent({
      event_type: patch.status === 'won' ? 'deal.won' : 'deal.lost',
      entity_type: 'deal',
      entity_id: id,
      payload: { status: patch.status, ...patch },
    });
  }
}

/**
 * Move um negócio de estágio e registra a mudança na timeline.
 * A atividade é o registro auditável — a coluna `stage_id` guarda apenas o
 * estado atual e perderia o histórico sozinha.
 */
export async function moveDealToStage(
  dealId: string,
  stageId: string,
  meta: { fromStageId?: string | null; stageName?: string } = {},
): Promise<void> {
  const wsId = await getWorkspaceId();
  const now = new Date().toISOString();

  const { data, error } = await supabaseExternal
    .from('crm_deals')
    .update({ stage_id: stageId, last_activity_at: now })
    .eq('id', dealId)
    .eq('workspace_id', wsId)
    .select('id');
  if (error) {
    logger.error('moveDealToStage failed', { error: error.message, dealId });
    throw error;
  }
  // Antes da atividade: a linha do tempo não pode registrar uma mudança que não houve.
  exigirLinhaGravada(data, 'mover este negócio');

  await logActivity({
    deal_id: dealId,
    activity_type: 'stage_change',
    body: meta.stageName ? `Movido para "${meta.stageName}"` : 'Mudança de estágio',
    metadata: { from_stage_id: meta.fromStageId ?? null, to_stage_id: stageId },
  });

  void emitCrmEvent({
    event_type: 'deal.stage_changed',
    entity_type: 'deal',
    entity_id: dealId,
    payload: {
      from_stage_id: meta.fromStageId ?? null,
      to_stage_id: stageId,
      stage_name: meta.stageName ?? null,
    },
  });
}

export async function softDeleteDeal(id: string): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('crm_deals')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
    .select('id');
  if (error) {
    logger.error('softDeleteDeal failed', { error: error.message });
    throw error;
  }
  exigirLinhaGravada(data, 'excluir este negócio');
}

// ═══ Pipelines & estágios ═══

export async function listPipelines(): Promise<CrmPipeline[]> {
  const wsId = await getWorkspaceId();
  const { data, error } = await supabaseExternal
    .from('crm_pipelines')
    .select('*')
    .eq('workspace_id', wsId)
    .is('deleted_at', null)
    .order('created_at', { ascending: true });
  if (error) {
    logger.error('listPipelines failed', { error: error.message });
    throw error;
  }
  return (data ?? []) as CrmPipeline[];
}

export async function listStages(pipelineId?: string): Promise<CrmStage[]> {
  const wsId = await getWorkspaceId();
  let query = supabaseExternal
    .from('crm_stages')
    .select('*')
    .eq('workspace_id', wsId)
    .is('deleted_at', null)
    .order('position', { ascending: true });
  if (pipelineId) query = query.eq('pipeline_id', pipelineId);

  const { data, error } = await query;
  if (error) {
    logger.error('listStages failed', { error: error.message });
    throw error;
  }
  return (data ?? []).map((r) => normalizeStage(r as Record<string, unknown>));
}

/** Cria um funil padrão com os estágios clássicos de vendas em PT-BR. */
export async function ensureDefaultPipeline(): Promise<CrmPipeline> {
  const existing = await listPipelines();
  const current = existing.find((p) => p.is_default) ?? existing[0];
  if (current) return current;

  const carimbo = await carimboDoInquilino();
  const { data, error } = await supabaseExternal
    .from('crm_pipelines')
    .insert({ ...carimbo, name: 'Funil Padrão', is_default: true })
    .select('*')
    .maybeSingle();
  if (error || !data) {
    logger.error('ensureDefaultPipeline failed', { error: error?.message });
    throw error ?? new Error('Falha ao criar funil padrão');
  }
  const pipeline = data as CrmPipeline;

  const defaults = [
    { name: 'Prospecção', position: 0, win_probability: 10 },
    { name: 'Qualificação', position: 1, win_probability: 25 },
    { name: 'Proposta', position: 2, win_probability: 50 },
    { name: 'Negociação', position: 3, win_probability: 75 },
    { name: 'Ganho', position: 4, win_probability: 100, is_won: true },
    { name: 'Perdido', position: 5, win_probability: 0, is_lost: true },
  ];

  const { error: stageError } = await supabaseExternal
    .from('crm_stages')
    .insert(defaults.map((s) => ({ ...s, ...carimbo, pipeline_id: pipeline.id })));
  if (stageError) {
    logger.error('ensureDefaultPipeline stages failed', { error: stageError.message });
    throw stageError;
  }
  return pipeline;
}

// ═══ Contatos & empresas ═══

export async function listContacts(search?: string, limit = 200): Promise<CrmContact[]> {
  const wsId = await getWorkspaceId();
  let query = supabaseExternal
    .from('crm_contacts')
    .select('*')
    .eq('workspace_id', wsId)
    .is('deleted_at', null)
    .order('updated_at', { ascending: false })
    .limit(limit);
  if (search) query = query.ilike('full_name', `%${search}%`);

  const { data, error } = await query;
  if (error) {
    logger.error('listContacts failed', { error: error.message });
    throw error;
  }
  return (data ?? []) as CrmContact[];
}

export async function listCompanies(search?: string, limit = 200): Promise<CrmCompany[]> {
  const wsId = await getWorkspaceId();
  let query = supabaseExternal
    .from('crm_companies')
    .select('*')
    .eq('workspace_id', wsId)
    .is('deleted_at', null)
    .order('updated_at', { ascending: false })
    .limit(limit);
  if (search) query = query.ilike('name', `%${search}%`);

  const { data, error } = await query;
  if (error) {
    logger.error('listCompanies failed', { error: error.message });
    throw error;
  }
  return (data ?? []).map((r) => normalizeCompany(r as Record<string, unknown>));
}

/** Só id e nome, para rotular contatos cuja empresa não está na lista carregada. */
export async function listCompanyNames(
  ids: string[],
): Promise<Array<Pick<CrmCompany, 'id' | 'name'>>> {
  if (ids.length === 0) return [];
  const wsId = await getWorkspaceId();
  const { data, error } = await supabaseExternal
    .from('crm_companies')
    .select('id, name')
    .eq('workspace_id', wsId)
    .in('id', ids);
  if (error) {
    logger.error('listCompanyNames failed', { error: error.message });
    throw error;
  }
  return data ?? [];
}

export async function createContact(
  input: Pick<CrmContact, 'full_name'> & Partial<Omit<CrmContact, 'id' | 'workspace_id'>>,
): Promise<CrmContact> {
  const carimbo = await carimboDoInquilino();
  const { data, error } = await supabaseExternal
    .from('crm_contacts')
    .insert(asJson({ ...input, ...carimbo }))
    .select('*')
    .maybeSingle();
  if (error || !data) {
    logger.error('createContact failed', { error: error?.message });
    throw error ?? new Error('Falha ao criar contato');
  }
  const created = data as CrmContact;
  void emitCrmEvent({
    event_type: 'contact.created',
    entity_type: 'contact',
    entity_id: created.id,
    payload: {
      full_name: created.full_name,
      email: created.email,
      phone: created.phone,
      company_id: created.company_id,
    },
  });
  return created;
}

export async function updateContact(id: string, patch: Partial<CrmContact>): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('crm_contacts')
    .update(asJson(patch))
    .eq('id', id)
    .select('id');
  if (error) {
    logger.error('updateContact failed', { error: error.message });
    throw error;
  }
  exigirLinhaGravada(data, 'alterar este contato');
  void emitCrmEvent({
    event_type: 'contact.updated',
    entity_type: 'contact',
    entity_id: id,
    payload: { changed_fields: Object.keys(patch), ...patch },
  });
}

export async function softDeleteContact(id: string): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('crm_contacts')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
    .select('id');
  if (error) {
    logger.error('softDeleteContact failed', { error: error.message });
    throw error;
  }
  exigirLinhaGravada(data, 'excluir este contato');
}

export async function createCompany(
  input: Pick<CrmCompany, 'name'> & Partial<Omit<CrmCompany, 'id' | 'workspace_id'>>,
): Promise<CrmCompany> {
  const carimbo = await carimboDoInquilino();
  const { data, error } = await supabaseExternal
    .from('crm_companies')
    .insert(asJson({ ...input, ...carimbo }))
    .select('*')
    .maybeSingle();
  if (error || !data) {
    logger.error('createCompany failed', { error: error?.message });
    throw error ?? new Error('Falha ao criar empresa');
  }
  const created = normalizeCompany(data as Record<string, unknown>);
  void emitCrmEvent({
    event_type: 'company.created',
    entity_type: 'company',
    entity_id: created.id,
    payload: {
      name: created.name,
      domain: created.domain,
      industry: created.industry,
    },
  });
  return created;
}

export async function updateCompany(id: string, patch: Partial<CrmCompany>): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('crm_companies')
    .update(asJson(patch))
    .eq('id', id)
    .select('id');
  if (error) {
    logger.error('updateCompany failed', { error: error.message });
    throw error;
  }
  exigirLinhaGravada(data, 'alterar esta empresa');
}

export async function softDeleteCompany(id: string): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('crm_companies')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
    .select('id');
  if (error) {
    logger.error('softDeleteCompany failed', { error: error.message });
    throw error;
  }
  exigirLinhaGravada(data, 'excluir esta empresa');
}

// ═══ Timeline ═══
export async function listActivities(
  ref: { dealId?: string; contactId?: string; companyId?: string },
  limit = 100,
): Promise<CrmActivity[]> {
  const wsId = await getWorkspaceId();
  let query = supabaseExternal
    .from('crm_activities')
    .select('*')
    .eq('workspace_id', wsId)
    .is('deleted_at', null)
    .order('occurred_at', { ascending: false })
    .limit(limit);

  if (ref.dealId) query = query.eq('deal_id', ref.dealId);
  if (ref.contactId) query = query.eq('contact_id', ref.contactId);
  if (ref.companyId) query = query.eq('company_id', ref.companyId);

  const { data, error } = await query;
  if (error) {
    logger.error('listActivities failed', { error: error.message });
    throw error;
  }
  return (data ?? []) as CrmActivity[];
}

export async function logActivity(
  input: Pick<CrmActivity, 'activity_type'> & Partial<Omit<CrmActivity, 'id' | 'workspace_id'>>,
): Promise<void> {
  const { error } = await supabaseExternal.from('crm_activities').insert(
    asJson({
      source: 'nexus',
      ...input,
      ...(await carimboDoInquilino()),
    }),
  );
  if (error) {
    logger.error('logActivity failed', { error: error.message });
    throw error;
  }
}

// ═══ Métricas de topo ═══

export interface CrmSummary {
  openCount: number;
  openAmount: number;
  wonCount: number;
  wonAmount: number;
  lostCount: number;
  winRate: number;
  weightedForecast: number;
}

/**
 * Resumo calculado no cliente. Passe todos os negócios (`listDealsForSummary`), não a página
 * da tela.
 * Mantém a Fase 1 sem view materializada — o forecast ponderado por estágio
 * entra na Fase 4, quando houver volume que justifique agregação no banco.
 */
export function summarizeDeals(deals: DealDoResumo[], stages: CrmStage[]): CrmSummary {
  const stageProb = new Map(stages.map((s) => [s.id, s.win_probability]));

  let openCount = 0;
  let openAmount = 0;
  let wonCount = 0;
  let wonAmount = 0;
  let lostCount = 0;
  let weightedForecast = 0;

  for (const deal of deals) {
    if (deal.status === 'open') {
      openCount += 1;
      openAmount += deal.amount;
      const probability = deal.stage_id ? (stageProb.get(deal.stage_id) ?? 0) : 0;
      weightedForecast += (deal.amount * probability) / 100;
    } else if (deal.status === 'won') {
      wonCount += 1;
      wonAmount += deal.amount;
    } else {
      lostCount += 1;
    }
  }

  const closed = wonCount + lostCount;
  return {
    openCount,
    openAmount,
    wonCount,
    wonAmount,
    lostCount,
    winRate: closed > 0 ? (wonCount / closed) * 100 : 0,
    weightedForecast,
  };
}

export function formatCurrency(value: number, currency = 'BRL'): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

/**
 * Dispara a reconciliação com o Bitrix24.
 *
 * O webhook entrega apenas o ID da entidade, criando registros "casca"
 * (`enrichment_json.sync_state = 'pending'`). Esta chamada hidrata esses
 * registros e executa a carga inicial. É idempotente por
 * (workspace_id, external_ref), então reexecutar é seguro.
 */
export async function syncFromBitrix24(
  entities: Array<'deal' | 'contact' | 'company' | 'lead'> = ['company', 'contact', 'deal'],
): Promise<Record<string, { inserted: number; updated: number; failed: number }>> {
  const wsId = await getWorkspaceId();
  const { data, error } = await supabaseExternal.functions.invoke('crm-bitrix-sync', {
    body: { workspace_id: wsId, entities },
  });
  if (error) {
    logger.error('crm-bitrix-sync falhou', error);
    throw error;
  }
  const summary = (
    data as {
      summary?: Record<string, { inserted: number; updated: number; failed: number }>;
    } | null
  )?.summary;
  return summary ?? {};
}

export interface Bitrix24Probe {
  connected: boolean;
  domain: string | null;
  error?: string;
}

/**
 * Diz se o workspace ainda tem credencial válida do Bitrix24.
 *
 * A edge `bitrix24-oauth` (action `status`) foi aposentada junto com o
 * `bitrix24-api`. Em vez de manter um endpoint público só para responder
 * "está conectado?", usamos a própria edge de migração com `entities: []`:
 * ela autentica, valida o vínculo com o workspace e lê o token, mas não
 * pagina nenhuma entidade — custo desprezível e nenhuma superfície nova.
 */
export async function syncFromBitrix24Probe(): Promise<Bitrix24Probe> {
  // O dominio vem da propria edge (ela le o portal do token no workspace), e
  // nao de `VITE_BITRIX24_DOMAIN`: uma env de build por workspace nunca
  // funcionaria, e o valor aparecia no bundle de todo mundo.
  let domain: string | null = null;
  const extrairDominio = (data: unknown): string | null => {
    const d = (data as { domain?: unknown; portal?: unknown } | null)?.domain;
    return typeof d === 'string' && d ? d : null;
  };
  try {
    const wsId = await getWorkspaceId();
    const { data, error } = await supabaseExternal.functions.invoke('crm-bitrix-sync', {
      body: { workspace_id: wsId, entities: [] },
    });
    domain = extrairDominio(data) ?? domain;
    if (error) {
      const message = 'message' in error ? String(error.message) : 'falha ao consultar';
      // "não configurado" / "não conectado" = ainda não migrou, não é erro de app.
      if (/conectado|configurado/i.test(message))
        return { connected: false, domain, error: message };
      throw error;
    }
    return { connected: true, domain };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/conectado|configurado/i.test(message)) return { connected: false, domain, error: message };
    logger.warn('syncFromBitrix24Probe falhou', { error: message });
    return { connected: false, domain, error: message };
  }
}

export interface EnrichOutcome {
  evaluated: number;
  updated: number;
  layers: { deterministic: number; heuristic: number; llm: number };
  /** Motivo de a camada de IA não ter rodado (orçamento do workspace estourado). */
  llm_skipped?: string | null;
}

/** Dispara o enriquecimento cascata (domínio → país → setor) das empresas com lacunas. */
export async function enrichCompanies(
  options: { limit?: number; useLlm?: boolean } = {},
): Promise<EnrichOutcome> {
  const wsId = await getWorkspaceId();
  const { data, error } = await supabaseExternal.functions.invoke('crm-enrich', {
    body: { workspace_id: wsId, limit: options.limit ?? 50, use_llm: options.useLlm ?? true },
  });
  if (error) {
    logger.error('crm-enrich falhou', error);
    throw error;
  }
  const result = data as Partial<EnrichOutcome> | null;
  return {
    evaluated: result?.evaluated ?? 0,
    updated: result?.updated ?? 0,
    layers: result?.layers ?? { deterministic: 0, heuristic: 0, llm: 0 },
    llm_skipped: result?.llm_skipped ?? null,
  };
}
