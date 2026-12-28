import { supabaseExternal } from '@/integrations/supabase/externalClient';

/**
 * Página padrão das listagens de GRC/resiliência. São tabelas de registro
 * operacional (dezenas a centenas de linhas) abertas numa tabela de tela; o teto
 * existe para nenhuma delas varrer a tabela quando o registro crescer.
 */
const GRC_PAGE_SIZE = 50;

/** A RLS filtra a linha e não devolve erro: zero linhas é recusa, não sucesso. */
const SEM_PERMISSAO = 'Só o responsável pelo sistema ou um administrador pode alterá-lo.';

export type BcpCategory = 'core' | 'supporting' | 'analytical' | 'external';
export type BcpCriticality = 'tier_1' | 'tier_2' | 'tier_3' | 'tier_4';
export type BcpSystemStatus = 'operational' | 'degraded' | 'down' | 'retired';
export type BcpTestType = 'tabletop' | 'walkthrough' | 'simulation' | 'full_failover';

export interface BusinessSystem {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  category: BcpCategory;
  criticality: BcpCriticality;
  rto_minutes: number;
  rpo_minutes: number;
  mtpd_hours: number;
  dependencies: string[];
  owner_id: string | null;
  recovery_strategy: string | null;
  status: BcpSystemStatus;
  last_tested_at: string | null;
  next_test_due: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface BcpTestRun {
  id: string;
  system_id: string;
  test_type: BcpTestType;
  executed_by: string;
  executed_at: string;
  scenario: string;
  actual_rto_minutes: number | null;
  actual_rpo_minutes: number | null;
  success: boolean;
  gaps: string[];
  action_items: string | null;
  notes: string | null;
  created_at: string;
}

export interface BcpSummary {
  total: number;
  tier_1: number;
  /** Degradados e fora do ar somados: a RPC não separa os dois. */
  degraded: number;
  tests_overdue: number;
  rto_breaches: number;
}

/**
 * `business_systems.dependencies` é `text[]` na migration e `text` em produção: ali a lista
 * chega escrita como literal do Postgres (`{erp,"banco, central"}`). Aceita as duas formas.
 */
export function parseDependencies(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw !== 'string') return [];
  const texto = raw.trim();
  if (!texto.startsWith('{') || !texto.endsWith('}')) return texto ? [texto] : [];
  const itens = texto.slice(1, -1).match(/"(?:[^"\\]|\\.)*"|[^,]+/g) ?? [];
  return itens
    .map((i) => (i.startsWith('"') ? i.slice(1, -1).replace(/\\(.)/g, '$1') : i.trim()))
    .filter(Boolean);
}

export async function listBusinessSystems(workspaceId: string): Promise<BusinessSystem[]> {
  const { data, error } = await supabaseExternal
    .from('business_systems')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('criticality', { ascending: true })
    .order('name', { ascending: true }).limit(GRC_PAGE_SIZE);
  if (error) throw error;
  return (data ?? []).map((s) => ({
    ...s,
    dependencies: parseDependencies(s.dependencies),
  })) as unknown as BusinessSystem[];
}

export async function listSystemTests(systemId: string): Promise<BcpTestRun[]> {
  const { data, error } = await supabaseExternal
    .from('bcp_test_runs')
    .select('*')
    .eq('system_id', systemId)
    .order('executed_at', { ascending: false }).limit(GRC_PAGE_SIZE);
  if (error) throw error;
  return (data ?? []) as BcpTestRun[];
}

/** Testes de vários sistemas, do mais recente para o mais antigo. */
export async function listTestsOfSystems(systemIds: string[]): Promise<BcpTestRun[]> {
  if (systemIds.length === 0) return [];
  const { data, error } = await supabaseExternal
    .from('bcp_test_runs')
    .select('*')
    .in('system_id', systemIds)
    .order('executed_at', { ascending: false })
    .limit(GRC_PAGE_SIZE);
  if (error) throw error;
  return (data ?? []) as BcpTestRun[];
}

export async function getBcpSummary(workspaceId: string): Promise<BcpSummary> {
  const { data, error } = await supabaseExternal.rpc('get_bcp_summary', {
    p_workspace_id: workspaceId,
  });
  if (error) throw error;
  // A RPC devolve uma lista de uma linha, com nomes próprios.
  const row = data?.[0];
  return {
    total: Number(row?.total_active ?? 0),
    tier_1: Number(row?.tier1 ?? 0),
    degraded: Number(row?.degraded ?? 0),
    tests_overdue: Number(row?.tests_overdue ?? 0),
    rto_breaches: Number(row?.breaches_rto ?? 0),
  };
}

export async function registerBusinessSystem(input: {
  workspace_id: string;
  name: string;
  description?: string | null;
  category?: BcpCategory;
  criticality?: BcpCriticality;
  rto_minutes?: number;
  rpo_minutes?: number;
  mtpd_hours?: number;
  dependencies?: string[];
  owner_id?: string | null;
  recovery_strategy?: string | null;
}): Promise<string> {
  const { data, error } = await supabaseExternal.rpc('register_business_system', {
    p_workspace_id: input.workspace_id,
    p_name: input.name,
    p_description: input.description ?? undefined,
    p_category: input.category ?? 'core',
    p_criticality: input.criticality ?? 'tier_3',
    p_rto_minutes: input.rto_minutes ?? 240,
    p_rpo_minutes: input.rpo_minutes ?? 60,
    p_mtpd_hours: input.mtpd_hours ?? 24,
    p_dependencies: input.dependencies ?? [],
    p_owner_id: input.owner_id ?? undefined,
    p_recovery_strategy: input.recovery_strategy ?? undefined,
  });
  if (error) throw error;
  return data as string;
}

export async function recordBcpTest(input: {
  system_id: string;
  test_type: BcpTestType;
  scenario: string;
  actual_rto_minutes?: number | null;
  actual_rpo_minutes?: number | null;
  success?: boolean;
  gaps?: string[];
  action_items?: string | null;
  notes?: string | null;
}): Promise<string> {
  const { data, error } = await supabaseExternal.rpc('record_bcp_test', {
    p_system_id: input.system_id,
    p_test_type: input.test_type,
    p_scenario: input.scenario,
    p_actual_rto_minutes: input.actual_rto_minutes ?? undefined,
    p_actual_rpo_minutes: input.actual_rpo_minutes ?? undefined,
    p_success: input.success ?? true,
    p_gaps: input.gaps ?? [],
    p_action_items: input.action_items ?? undefined,
    p_notes: input.notes ?? undefined,
  });
  if (error) throw error;
  return data as string;
}

export async function updateSystemStatus(systemId: string, status: BcpSystemStatus): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('business_systems')
    .update({ status })
    .eq('id', systemId)
    .select('id');
  if (error) throw error;
  if (!data?.length) throw new Error(SEM_PERMISSAO);
}

/** Lista como literal do Postgres: a coluna é `text` em produção e `text[]` na migration. */
function literalDeLista(itens: string[]): string {
  return `{${itens.map((i) => `"${i.replace(/(["\\])/g, '\\$1')}"`).join(',')}}`;
}

export type EdicaoDoSistema = Pick<
  BusinessSystem,
  | 'name'
  | 'description'
  | 'category'
  | 'criticality'
  | 'rto_minutes'
  | 'rpo_minutes'
  | 'mtpd_hours'
  | 'dependencies'
  | 'recovery_strategy'
>;

/** Corrige o cadastro. Mudar a criticidade muda a cadência e, com ela, a data do próximo teste. */
export async function updateBusinessSystem(
  atual: BusinessSystem,
  edicao: EdicaoDoSistema,
): Promise<void> {
  const { dependencies, ...campos } = edicao;
  const proximoTeste = new Date(atual.last_tested_at ?? atual.created_at);
  proximoTeste.setDate(proximoTeste.getDate() + TIER_CADENCE_DAYS[edicao.criticality]);
  const { data, error } = await supabaseExternal
    .from('business_systems')
    .update({
      ...campos,
      dependencies: literalDeLista(dependencies),
      ...(edicao.criticality !== atual.criticality
        ? { next_test_due: proximoTeste.toISOString() }
        : {}),
    })
    .eq('id', atual.id)
    .select('id');
  if (error) throw error;
  if (!data?.length) throw new Error(SEM_PERMISSAO);
}

// ============ Helpers ============
export function isTestOverdue(system: Pick<BusinessSystem, 'next_test_due' | 'status'>): boolean {
  if (system.status === 'retired') return false;
  if (!system.next_test_due) return true;
  return new Date(system.next_test_due) < new Date();
}

export function daysUntilTest(system: Pick<BusinessSystem, 'next_test_due'>): number | null {
  if (!system.next_test_due) return null;
  const ms = new Date(system.next_test_due).getTime() - Date.now();
  return Math.round(ms / 86_400_000);
}

export function isRtoBreach(
  test: Pick<BcpTestRun, 'actual_rto_minutes'>,
  system: Pick<BusinessSystem, 'rto_minutes'>,
): boolean {
  return test.actual_rto_minutes != null && test.actual_rto_minutes > system.rto_minutes;
}

export function isRpoBreach(
  test: Pick<BcpTestRun, 'actual_rpo_minutes'>,
  system: Pick<BusinessSystem, 'rpo_minutes'>,
): boolean {
  return test.actual_rpo_minutes != null && test.actual_rpo_minutes > system.rpo_minutes;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h${m}m`;
}

export const TIER_LABEL: Record<BcpCriticality, string> = {
  tier_1: 'Tier 1 — Crítico',
  tier_2: 'Tier 2 — Alto',
  tier_3: 'Tier 3 — Médio',
  tier_4: 'Tier 4 — Baixo',
};

export const TIER_CADENCE_DAYS: Record<BcpCriticality, number> = {
  tier_1: 90,
  tier_2: 180,
  tier_3: 365,
  tier_4: 730,
};

export const CATEGORY_LABEL: Record<BcpCategory, string> = {
  core: 'Core',
  supporting: 'Suporte',
  analytical: 'Analítico',
  external: 'Externo',
};

export const STATUS_LABEL: Record<BcpSystemStatus, string> = {
  operational: 'Operacional',
  degraded: 'Degradado',
  down: 'Indisponível',
  retired: 'Aposentado',
};

export const TEST_TYPE_LABEL: Record<BcpTestType, string> = {
  tabletop: 'Tabletop',
  walkthrough: 'Walkthrough',
  simulation: 'Simulação',
  full_failover: 'Failover completo',
};
