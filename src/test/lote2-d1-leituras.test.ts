/**
 * Leitura que falha sobe para a tela, resumo de RPC lê os nomes que o banco devolve e
 * agregado não soma recorte.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

const db = getSharedSupabaseMock('lote2-d1-leituras');
vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('lote2-d1-leituras').client };
});
vi.mock('@/integrations/supabase/client', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabase: m.getSharedSupabaseMock('lote2-d1-leituras').client };
});
vi.mock('@/lib/agentService', () => ({ getWorkspaceId: async () => 'ws-ativo' }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { fetchAgentDailyMetrics } from '@/services/agentDailyMetricsService';
import { getAgentDayDetails } from '@/services/agentDayDetailsService';
import { getAgentBehaviorImpact } from '@/services/agentBehaviorImpactService';
import { fetchAgentPromptContext } from '@/services/agentPromptSimulationService';
import { groupBySession, listAgentTraces, type AgentTraceRow } from '@/services/agentTracesService';
import { listAuditEntries } from '@/services/auditLogService';
import { getAssetSummary } from '@/services/assetInventoryService';
import { getBcpSummary, parseDependencies } from '@/services/bcpService';
import { getChangeSummary } from '@/services/changeManagementService';
import { listAgentsForDashboard, getUnresolvedAlerts } from '@/services/dashboardService';
import { getDataStorageStats } from '@/services/dataStorageService';
import { listDeployedAgents } from '@/services/deploymentsService';
import { buscarEmPaginas } from '@/services/buscarEmPaginas';
import { promoverVersao, reverterParaVersao } from '@/services/canaryService';
import { createSchedule, getNextCronRun, getScheduleStats } from '@/services/cronSchedulerService';

const NEGADO = { message: 'permission denied' };

beforeEach(() => {
  db.reset();
  db.setUser({ id: 'u1' });
});

describe('falha de leitura não vira zero nem lista vazia', () => {
  it.each([
    ['métricas diárias', () => fetchAgentDailyMetrics()],
    ['detalhe do dia', () => getAgentDayDetails('a1', '2026-12-27')],
    ['impacto comportamental', () => getAgentBehaviorImpact('a1')],
    ['trilha de auditoria', () => listAuditEntries()],
    ['agentes do dashboard', () => listAgentsForDashboard()],
    ['alertas do dashboard', () => getUnresolvedAlerts()],
  ])('%s', async (_nome, ler) => {
    db.setResult({ data: null, error: NEGADO });
    await expect(ler()).rejects.toMatchObject(NEGADO);
  });

  it('canais de deploy: conexões ilegíveis não viram "inativo"', async () => {
    db.setTableResult('agents', { data: [{ id: 'a1', config: {} }], error: null });
    db.setTableResult('deploy_connections', { data: null, error: NEGADO });
    await expect(listDeployedAgents()).rejects.toMatchObject(NEGADO);
  });

  it('armazenamento: contagem que falhou sai como `null`, e o total também', async () => {
    db.setResult({ data: null, count: 4, error: null });
    db.setTableResult('agent_traces', { data: null, error: NEGADO });
    await expect(getDataStorageStats()).resolves.toMatchObject({
      agents: 4,
      traces: null,
      total: null,
    });
  });
});

describe('resumos: a RPC devolve uma lista de uma linha com nomes próprios', () => {
  it('ativos', async () => {
    db.setRpcResult('get_asset_summary', {
      data: [{ total_assets: 9, no_owner: 2, no_audit_90d: 3, warranty_expiring_30d: 1 }],
      error: null,
    });
    await expect(getAssetSummary('w')).resolves.toEqual({
      total: 9,
      no_owner: 2,
      audit_overdue: 3,
      warranty_expiring: 1,
    });
  });

  it('continuidade de negócio', async () => {
    db.setRpcResult('get_bcp_summary', {
      data: [{ total_active: 7, tier1: 2, tests_overdue: 1, breaches_rto: 4, degraded: 3 }],
      error: null,
    });
    await expect(getBcpSummary('w')).resolves.toEqual({
      total: 7,
      tier_1: 2,
      tests_overdue: 1,
      rto_breaches: 4,
      degraded: 3,
    });
  });

  it('gestão de mudanças', async () => {
    db.setRpcResult('get_change_summary', {
      data: [{ pending_approval: 5, scheduled_7d: 2, active_freezes: 1, success_rate_30d: '87.5' }],
      error: null,
    });
    await expect(getChangeSummary('w')).resolves.toEqual({
      pending: 5,
      scheduled_7d: 2,
      in_freeze: 1,
      success_rate_30d: 87.5,
    });
  });

  it.each([
    [['a', 'b'], ['a', 'b']],
    ['{erp,"banco, central","com \\"aspas\\""}', ['erp', 'banco, central', 'com "aspas"']],
    ['{}', []],
    [null, []],
  ])('dependências do sistema: %j', (cru, esperado) => {
    expect(parseDependencies(cru)).toEqual(esperado);
  });
});

it('simulador de prompt lê as skills direto de `skill_registry`, na ordem instalada', async () => {
  db.setTableResult('agents', { data: { id: 'a1', name: 'Nexus', config: {} }, error: null });
  db.setTableResult('agent_installed_skills', {
    data: [{ skill_id: 's2' }, { skill_id: 's1' }, { skill_id: 'sumiu' }],
    error: null,
  });
  db.setTableResult('skill_registry', {
    data: [
      { id: 's1', name: 'Um', description: 'd1', category: 'c' },
      { id: 's2', name: 'Dois', description: null, category: null },
    ],
    error: null,
  });
  const contexto = await fetchAgentPromptContext('a1');
  expect(contexto?.skills.map((s) => s.name)).toEqual(['Dois', 'Um']);
  // O embed pela FK de `skill_id` cai em `skill_registry_old`, sem as colunas pedidas.
  expect(db.calls.select).not.toHaveBeenCalledWith(expect.stringContaining('skill_registry:'));
});

describe('leitura em páginas', () => {
  const banco = Array.from({ length: 2300 }, (_, i) => i);
  const pagina = async (de: number, ate: number) => ({
    data: banco.slice(de, Math.min(ate + 1, de + 1000)),
    error: null,
  });

  it('lê até o fim', async () => {
    const r = await buscarEmPaginas(pagina);
    expect(r.linhas).toEqual(banco);
    expect(r.completo).toBe(true);
  });

  it('avisa quando para no teto', async () => {
    const r = await buscarEmPaginas(pagina, 1500);
    expect(r.linhas).toHaveLength(1500);
    expect(r.completo).toBe(false);
  });
});

describe('traces', () => {
  const trace = (id: string, extra: Record<string, unknown> = {}) =>
    ({ id, agent_id: 'a1', session_id: 's', level: 'info', event: 'x', created_at: '2026-12-27T10:00:00Z', ...extra }) as AgentTraceRow;

  it('a busca conta o que casou, não o total do banco', async () => {
    db.setTableResult('agent_traces', {
      data: [trace('1', { input: { texto: 'Boleto' } }), trace('2')],
      count: 800,
      error: null,
    });
    const r = await listAgentTraces({ search: 'boleto' });
    expect(r.traces.map((t) => t.id)).toEqual(['1']);
    expect(r.total).toBe(1);
  });

  it('`critical` conta como erro na execução', () => {
    const [grupo] = groupBySession([trace('1', { level: 'critical' }), trace('2')]);
    expect(grupo.counts).toEqual({ info: 1, warning: 0, error: 1 });
  });
});

describe('canary', () => {
  it('promover falha quando o histórico não tem a versão, sem mexer no agente', async () => {
    db.setTableResult('agent_versions', { data: [], error: null });
    await expect(promoverVersao('a1', 3)).rejects.toThrow('v3');
    expect(db.calls.update).not.toHaveBeenCalledWith(expect.objectContaining({ version: 3 }));
  });

  it('rollback marca a versão como estável no histórico', async () => {
    db.setTableResult('agents', { data: [{ id: 'a1' }], error: null });
    db.setTableResult('agent_versions', { data: [{ version: 2 }], error: null });
    await reverterParaVersao('a1', 2);
    expect(db.calls.update).toHaveBeenCalledWith(
      expect.objectContaining({ environment: 'production', promoted_at: expect.any(String) }),
    );
  });
});

describe('agendamento no fuso de Brasília', () => {
  afterEach(() => vi.useRealTimers());

  const criar = async (input: Record<string, unknown>) => {
    vi.useFakeTimers({ now: new Date('2026-12-27T10:00:00Z'), toFake: ['Date'] });
    db.setTableResult('cron_schedules', { data: { id: 'c1' }, error: null });
    await createSchedule({ name: 'n', target_type: 'workflow', target_id: 't', ...input } as never);
    return (db.calls.insert.mock.calls[0][0] as { next_run_at: string }).next_run_at;
  };

  it('cron das 9h roda às 9h de Brasília, também em dezembro (sem horário de verão)', async () => {
    await expect(criar({ frequency: 'cron', cron_expression: '0 9 * * *' })).resolves.toBe(
      '2026-12-27T12:00:00.000Z',
    );
  });

  it('diário usa a expressão escolhida, não a meia-noite', async () => {
    await expect(criar({ frequency: 'daily', cron_expression: '0 9 * * *' })).resolves.toBe(
      '2026-12-27T12:00:00.000Z',
    );
  });

  it('diário sem expressão cai na meia-noite de Brasília', async () => {
    await expect(criar({ frequency: 'daily' })).resolves.toBe('2026-12-28T03:00:00.000Z');
  });

  it('outro fuso: os segundos do relógio não deslocam o minuto', () => {
    const agora = new Date('2026-07-10T10:00:00.700Z');
    expect(getNextCronRun('0 9 * * *', agora, 'America/New_York').toISOString()).toBe(
      '2026-07-10T13:00:00.000Z',
    );
  });

  it('taxa de sucesso vem da contagem do banco', async () => {
    db.setTableResult('cron_schedules', { data: [], error: null });
    db.setTableResult('cron_schedule_executions', {
      data: [{ duration_ms: 10 }, { duration_ms: 30 }],
      count: 5000,
      error: null,
    });
    await expect(getScheduleStats()).resolves.toMatchObject({
      total_executions: 5000,
      success_rate: 100,
      avg_duration_ms: 20,
    });
  });
});
