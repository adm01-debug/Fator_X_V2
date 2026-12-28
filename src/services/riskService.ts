import { supabaseExternal } from '@/integrations/supabase/externalClient';

/**
 * Página padrão das listagens de GRC/resiliência. São tabelas de registro
 * operacional (dezenas a centenas de linhas) abertas numa tabela de tela; o teto
 * existe para nenhuma delas varrer a tabela quando o registro crescer.
 */
const GRC_PAGE_SIZE = 50;

export type RiskCategory =
  | 'strategic'
  | 'operational'
  | 'technical'
  | 'security'
  | 'compliance'
  | 'financial'
  | 'reputational';
export type RiskTreatment = 'accept' | 'mitigate' | 'transfer' | 'avoid';
export type RiskStatus = 'identified' | 'assessed' | 'treated' | 'monitored' | 'closed';

/** As colunas que `listRisks` traz. Subconjunto de `Risk` — usar `Risk` aqui
 * prometeria campos que a consulta nao seleciona. */
export type RiskListItem = Pick<
  Risk,
  | 'id'
  | 'title'
  | 'description'
  | 'category'
  | 'likelihood'
  | 'impact'
  | 'inherent_score'
  | 'residual_score'
  | 'treatment'
  | 'mitigation_plan'
  | 'status'
  | 'next_review_due'
  | 'created_at'
>;

export interface Risk {
  id: string;
  workspace_id: string;
  title: string;
  description: string | null;
  category: RiskCategory;
  likelihood: number;
  impact: number;
  inherent_score: number;
  residual_score: number | null;
  treatment: RiskTreatment;
  mitigation_plan: string | null;
  owner_id: string | null;
  status: RiskStatus;
  identified_at: string;
  next_review_due: string;
  closed_at: string | null;
  related_finding_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface RiskReviewEvent {
  id: string;
  risk_id: string;
  reviewed_by: string;
  reviewed_at: string;
  previous_residual_score: number | null;
  new_residual_score: number | null;
  notes: string | null;
}

export interface RiskSummary {
  total: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
  overdue_reviews: number;
  untreated: number;
  closed: number;
  by_category: Record<string, number>;
  by_treatment: Record<string, number>;
  heatmap: { likelihood: number; impact: number; count: number }[];
}

export function getRiskLevel(score: number | null): 'critical' | 'high' | 'medium' | 'low' {
  if (score === null) return 'low';
  if (score >= 15) return 'critical';
  if (score >= 9) return 'high';
  if (score >= 4) return 'medium';
  return 'low';
}

export function getRiskLevelColor(level: 'critical' | 'high' | 'medium' | 'low'): string {
  switch (level) {
    case 'critical':
      return 'bg-destructive text-destructive-foreground';
    case 'high':
      return 'bg-nexus-amber/80 text-background';
    case 'medium':
      return 'bg-nexus-yellow/80 text-background';
    case 'low':
      return 'bg-nexus-emerald/80 text-background';
  }
}

export function isReviewOverdue(nextReviewDue: string): boolean {
  return new Date(nextReviewDue) < new Date();
}

// Etapa 192 do docs/qa/04-PLANO.md: a selecao e a ordenacao daqui sao as que a
// RiskRegisterPage usava inline. Sao as do que esta no ar — a tela e a referencia,
// o servico se ajusta a ela e nao o contrario.
const RISK_LIST_COLUMNS =
  'id, title, description, category, likelihood, impact, inherent_score, residual_score, treatment, ' +
  'mitigation_plan, status, next_review_due, created_at';

/**
 * Registro de riscos do workspace. Alimenta a matriz 5x5 e os indicadores da tela,
 * que contam a lista inteira; por isso a leitura vai até o fim em páginas de
 * `GRC_PAGE_SIZE` em vez de um teto.
 */
export async function listRisks(workspaceId: string): Promise<RiskListItem[]> {
  const out: RiskListItem[] = [];
  for (let from = 0; ; from += GRC_PAGE_SIZE) {
    const { data, error } = await supabaseExternal
      .from('risk_register')
      .select(RISK_LIST_COLUMNS)
      .eq('workspace_id', workspaceId)
      .order('inherent_score', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + GRC_PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as unknown as RiskListItem[];
    out.push(...page);
    if (page.length < GRC_PAGE_SIZE) break;
  }
  return out;
}

/**
 * Troca de status fora do encerramento. `closed` NAO passa por aqui: ele tem RPC
 * propria (`closeRisk`) porque grava `closed_at` e audita. Espelha o UPDATE que a
 * pagina fazia direto na tabela.
 */
export async function setRiskStatus(
  riskId: string,
  status: Exclude<RiskStatus, 'closed'>,
): Promise<void> {
  const { error } = await supabaseExternal
    .from('risk_register')
    .update({ status })
    .eq('id', riskId);
  if (error) throw error;
}

export async function listRiskReviews(riskId: string): Promise<RiskReviewEvent[]> {
  const { data, error } = await supabaseExternal
    .from('risk_review_events')
    .select('*')
    .eq('risk_id', riskId)
    .order('reviewed_at', { ascending: false })
    .limit(GRC_PAGE_SIZE);
  if (error) throw error;
  return (data ?? []) as RiskReviewEvent[];
}

export async function registerRisk(params: {
  workspaceId: string;
  title: string;
  description?: string;
  category: RiskCategory;
  likelihood: number;
  impact: number;
  treatment?: RiskTreatment;
  mitigationPlan?: string;
  ownerId?: string;
  relatedFindingId?: string;
}): Promise<string> {
  const { data, error } = await supabaseExternal.rpc('register_risk', {
    p_workspace_id: params.workspaceId,
    p_title: params.title,
    p_description: params.description ?? '',
    p_category: params.category,
    p_likelihood: params.likelihood,
    p_impact: params.impact,
    p_treatment: params.treatment ?? 'mitigate',
    p_mitigation_plan: params.mitigationPlan ?? undefined,
    p_owner_id: params.ownerId ?? undefined,
    p_related_finding_id: params.relatedFindingId ?? undefined,
  });
  if (error) throw error;
  return data as string;
}

export async function reviewRisk(
  riskId: string,
  newResidualScore: number,
  notes?: string,
): Promise<string> {
  const { data, error } = await supabaseExternal.rpc('review_risk', {
    p_risk_id: riskId,
    p_new_residual_score: newResidualScore,
    p_notes: notes ?? undefined,
  });
  if (error) throw error;
  return data as string;
}

export async function closeRisk(riskId: string, notes?: string): Promise<void> {
  const { error } = await supabaseExternal.rpc('close_risk', {
    p_risk_id: riskId,
    p_notes: notes ?? undefined,
  });
  if (error) throw error;
}

export async function getRiskSummary(workspaceId: string): Promise<RiskSummary> {
  const { data, error } = await supabaseExternal.rpc('get_risk_summary', {
    p_workspace_id: workspaceId,
  });
  if (error) throw error;
  return data as unknown as RiskSummary;
}
