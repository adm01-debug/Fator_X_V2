/**
 * Nexus Agents Studio — Billing Service
 * Budget management, cost tracking, pricing.
 */
export interface UsageSummary {
  totalCost: number;
  totalTokens: number;
  byType: Record<string, number>;
  recordCount: number;
  period: string;
  since: string;
  /** Há mais linhas que o teto: os totais são **parciais**. */
  truncated: boolean;
}

export interface AgentUsageRow {
  id: string;
  agent_id: string;
  date: string;
  total_cost_usd: number | null;
  tokens_input: number | null;
  tokens_output: number | null;
  requests: number | null;
  error_count: number | null;
  avg_latency_ms: number | null;
}

export interface UsageRecordRow {
  id: string;
  workspace_id: string;
  record_type: string;
  tokens: number | null;
  cost_usd: number | null;
  created_at: string;
}

export interface BudgetRow {
  id: string;
  workspace_id: string;
  name: string;
  limit_usd: number;
  current_usd: number | null;
  alert_threshold: number | null;
  period: string;
  is_active: boolean;
  created_at: string;
}

export interface ModelPricingRow {
  id: string;
  model_pattern: string;
  input_cost_per_1k: number;
  output_cost_per_1k: number;
}
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { classificarErro, type DisponibilidadeObjeto } from '@/lib/postgrestAvailability';
import { carimboDoInquilino } from '@/lib/inquilino';

// ═══ Usage ═══

export async function getUsageSummary(
  period: 'day' | 'week' | 'month' = 'week',
  limit = 10000,
): Promise<UsageSummary> {
  const now = new Date();
  const periodMs = period === 'day' ? 86400000 : period === 'week' ? 604800000 : 2592000000;
  const since = new Date(now.getTime() - periodMs).toISOString();

  // Usa o client EXTERNO — `usage_records` vive no banco de dados externo, o
  // mesmo lido por `getUsageRecords`. Ler pelo client local devolvia zero
  // consumo, o que fazia `checkBudgetStatus` reportar "ok" com o orçamento
  // estourado (o budget vem do externo, o consumo vinha do local).
  //
  // Aqui a paginação da etapa 249 NÃO se aplica: a função soma, e paginar uma
  // soma devolve soma parcial silenciosa. O teto existe para não trazer o mês
  // inteiro de um workspace ativo; quando ele é atingido, `truncated` avisa que
  // os totais são parciais — o consumidor precisa exibir isso. A correção
  // definitiva é uma RPC de agregação (DDL, etapa própria).
  const { data, error, count } = await supabaseExternal
    .from('usage_records')
    .select('cost_usd, record_type, tokens, created_at', { count: 'exact' })
    .gte('created_at', since)
    .order('created_at', { ascending: true })
    .limit(limit);

  if (error) throw error;

  type UsageRow = {
    cost_usd: number | null;
    record_type: string | null;
    tokens: number | null;
    created_at: string;
  };
  const records = (data || []) as UsageRow[];
  const totalCost = records.reduce((s, r) => s + Number(r.cost_usd || 0), 0);
  const totalTokens = records.reduce((s, r) => s + Number(r.tokens || 0), 0);

  const byType: Record<string, number> = {};
  records.forEach((r) => {
    const type = String(r.record_type || 'llm');
    byType[type] = (byType[type] || 0) + Number(r.cost_usd || 0);
  });

  return {
    totalCost,
    totalTokens,
    byType,
    recordCount: records.length,
    period,
    since,
    truncated: (count ?? records.length) > records.length,
  };
}

const AGENT_USAGE_COLUMNS =
  'id, agent_id, date, total_cost_usd, tokens_input, tokens_output, requests, error_count, avg_latency_ms';

export async function getAgentUsage(
  days = 30,
  limit = 500,
  offset = 0,
): Promise<{ data: AgentUsageRow[]; total: number }> {
  const since = new Date();
  since.setDate(since.getDate() - days);
  const { data, error, count } = await supabaseExternal
    .from('agent_usage')
    .select(AGENT_USAGE_COLUMNS, { count: 'exact' })
    .gte('date', since.toISOString().split('T')[0])
    .order('date', { ascending: true })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  const rows = (data as unknown as AgentUsageRow[]) ?? [];
  return { data: rows, total: count ?? rows.length };
}

export async function getUsageRecords(limit = 50): Promise<UsageRecordRow[]> {
  // `usage_records_cost_safe` é a view de column-level security: `cost_usd` e
  // `metadata` só voltam para admin do workspace (NULL/'{}' para os demais).
  // Ler `usage_records` cru expunha o custo de todos os agentes a qualquer membro.
  const { data, error } = await supabaseExternal
    .from('usage_records_cost_safe')
    .select('id, workspace_id, record_type, tokens, cost_usd, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data as unknown as UsageRecordRow[]) ?? [];
}

// ═══ Budgets ═══

export async function listBudgets(
  limit = 50,
  offset = 0,
): Promise<{ data: BudgetRow[]; total: number }> {
  const { data, error, count } = await supabaseExternal
    .from('budgets')
    .select(
      'id, workspace_id, name, limit_usd, current_usd, alert_threshold, period, is_active, created_at',
      {
        count: 'exact',
      },
    )
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  const rows = (data as unknown as BudgetRow[]) ?? [];
  return { data: rows, total: count ?? rows.length };
}

export async function getBudget(workspaceId: string) {
  const { data, error } = await supabaseExternal
    .from('budgets')
    .select('*')
    .eq('workspace_id', workspaceId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function createBudget(workspaceId: string, name: string, limitUsd: number) {
  const { data, error } = await supabaseExternal
    .from('budgets')
    .insert({ name, limit_usd: limitUsd, ...(await carimboDoInquilino(workspaceId)) })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteBudget(id: string) {
  const { error } = await supabaseExternal.from('budgets').delete().eq('id', id);
  if (error) throw error;
}

// Etapa 198 do docs/qa/04-PLANO.md: o limiar de alerta e' configurado por workspace
// (`budgets.alert_threshold`, gravado pela `/budgets` como FRACAO de 0 a 1) e aqui
// era ignorado — o alerta disparava em 80% fixo, diferente do que a propria tela
// mostrava. `percentage` nesta funcao e' 0..100, por isso a conversao unica abaixo.
export const DEFAULT_ALERT_THRESHOLD = 0.8;

export function budgetStatusFor(
  used: number,
  limit: number,
  alertThreshold: number | null | undefined,
): { status: 'ok' | 'warning' | 'exceeded'; percentage: number } {
  // Limite nulo/zero nao vira alerta: nada a dividir (mesmo comportamento de antes).
  if (!(limit > 0)) return { status: 'ok', percentage: 0 };
  const percentage = (used / limit) * 100;
  const threshold = (alertThreshold ?? DEFAULT_ALERT_THRESHOLD) * 100;
  const status = percentage >= 100 ? 'exceeded' : percentage >= threshold ? 'warning' : 'ok';
  return { status, percentage: Math.round(percentage) };
}

export async function checkBudgetStatus(workspaceId: string) {
  const budget = await getBudget(workspaceId);
  if (!budget) return { status: 'no_budget' as const, used: 0, limit: 0, percentage: 0 };

  const usage = await getUsageSummary('month');
  const limit = budget.limit_usd ?? 0;
  const { status, percentage } = budgetStatusFor(usage.totalCost, limit, budget.alert_threshold);

  // `truncated` sobe junto: um status "ok" com consumo parcial é a mentira de
  // orçamento que já aconteceu nesta função uma vez (fonte errada de consumo).
  return { status, used: usage.totalCost, limit, percentage, truncated: usage.truncated };
}

// ═══ Pricing ═══

export async function getModelPricing(
  limit = 50,
  offset = 0,
): Promise<{ data: ModelPricingRow[]; total: number }> {
  // Apenas faixas vigentes: preco encerrado nao deve cobrar chamada nova.
  const { data, error, count } = await supabaseExternal
    .from('model_pricing')
    .select('id, model_pattern, input_cost_per_1k, output_cost_per_1k', { count: 'exact' })
    .is('effective_to', null)
    .order('model_pattern')
    .range(offset, offset + limit - 1);
  if (error) throw error;
  const rows = (data as unknown as ModelPricingRow[]) ?? [];
  return { data: rows, total: count ?? rows.length };
}

export interface UsoDiarioLinha {
  usage_date: string;
  total_tokens: number;
  total_cost_usd: number;
}

export interface UsoDiario {
  /** Nome do objeto citado quando ele falta ou nega permissao. */
  objeto: string;
  disponibilidade: DisponibilidadeObjeto;
  linhas: UsoDiarioLinha[];
}

/**
 * Consumo agregado por dia, lido da funcao `get_workspace_daily_usage_v2`
 * (ja agrega no banco por workspace e janela).
 *
 * A agregacao fica no banco de proposito: somar `usage_records` no cliente
 * exigia trazer o historico inteiro e devolvia zero consumo quando a leitura
 * estourava o teto.
 */
export async function getUsoDiario(workspaceId: string, dias = 30): Promise<UsoDiario> {
  const objeto = 'get_workspace_daily_usage_v2';
  const { data, error } = await supabaseExternal.rpc(objeto, {
    p_workspace_id: workspaceId,
    p_days: dias,
  });

  if (error) {
    const disponibilidade = classificarErro(error);
    if (disponibilidade === 'ok' || disponibilidade === null) throw error;
    return { objeto, disponibilidade, linhas: [] };
  }

  const linhas = ((data ?? []) as UsoDiarioLinha[]).map((l) => ({
    usage_date: String(l.usage_date),
    total_tokens: Number(l.total_tokens ?? 0),
    total_cost_usd: Number(l.total_cost_usd ?? 0),
  }));
  return { objeto, disponibilidade: 'ok', linhas };
}

export interface ProjecaoDoMes {
  /** Gasto já registrado no mês corrente. */
  gasto: number;
  /** Gasto estimado até o último dia do mês, no ritmo dos dias já corridos. */
  projetado: number;
  diasCorridos: number;
  diasDoMes: number;
}

/**
 * Projeção de fim de mês a partir do consumo diário já gravado: ritmo médio dos dias corridos
 * vezes os dias do mês. `usage_date` é a data em UTC, então o mês corrente também é o de UTC.
 */
export function projetarFimDoMes(linhas: UsoDiarioLinha[], agora = new Date()): ProjecaoDoMes {
  const mes = agora.toISOString().slice(0, 7);
  const gasto = linhas
    .filter((l) => l.usage_date.slice(0, 7) === mes)
    .reduce((s, l) => s + l.total_cost_usd, 0);
  const diasCorridos = agora.getUTCDate();
  const diasDoMes = new Date(
    Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return { gasto, projetado: (gasto / diasCorridos) * diasDoMes, diasCorridos, diasDoMes };
}
