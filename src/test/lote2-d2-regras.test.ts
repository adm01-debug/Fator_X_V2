/** Estado do builder, circuit breaker, métricas e pontuações sem valor inventado. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarBanco } from './lote2-d2-banco-falso';

const h = vi.hoisted(() => ({
  banco: null as unknown as ReturnType<typeof import('./lote2-d2-banco-falso').criarBanco>,
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
  erroDeLog: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: h.toast }));
vi.mock('@/lib/logger', () => ({ logger: { error: h.erroDeLog, warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/agentService', () => ({ getWorkspaceId: async () => 'ws-ativo' }));
vi.mock('@/lib/auditService', () => ({ audit: { agentUpdated: vi.fn(), agentCreated: vi.fn() } }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) } },
}));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { from: (t: string) => h.banco.from(t) },
}));

h.banco = criarBanco();
const { banco } = h;

import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import { DEFAULT_AGENT } from '@/data/agentBuilderData';
import {
  canExecute,
  executeWithCircuitBreaker,
  getCircuitBreaker,
  recordCircuitFailure,
  recordCircuitSuccess,
} from '@/services/retryEngineService';
import { compare, computeMetric, formatMetricValue } from '@/lib/alertMetrics';
import { loadMetricRules, saveMetricRules } from '@/lib/metricsAlertRules';
import { computeReadinessScore } from '@/lib/agentReadiness';
import { computeReadiness } from '@/lib/agentReadinessScore';
import { generateScenarios, runSimulation } from '@/services/e2eeSimulationService';
import type { AgentConfig } from '@/types/agentTypes';
import type { AgentTraceRow } from '@/services/agentTracesService';

beforeEach(() => {
  banco.limpar();
  vi.clearAllMocks();
});
afterEach(() => vi.useRealTimers());

describe('salvar no builder', () => {
  const abrir = () =>
    useAgentBuilderStore.setState({
      agent: { ...DEFAULT_AGENT, id: 'ag-1', name: 'A', version: 3, tools: [] },
      isDirty: true,
      isSaving: false,
    } as never);
  const estado = () => useAgentBuilderStore.getState();

  beforeEach(() => {
    banco.responder('agents', 'select', {
      data: [{ id: 'ag-1', version: 3, workspace_id: 'ws-do-agente' }],
    });
    abrir();
  });

  it('falhou: continua com alteração pendente e avisa', async () => {
    banco.responder('agents', 'update', { data: null, error: { message: 'negado' } });
    await estado().saveAgent();
    expect(estado().isDirty).toBe(true);
    expect(estado().isSaving).toBe(false);
    expect(h.toast.error).toHaveBeenCalledWith('O agente não foi salvo', { description: 'negado' });
  });

  it('gravou: fica limpo e a versão nasce no workspace do agente', async () => {
    await estado().saveAgent();
    expect(estado().isDirty).toBe(false);
    expect(banco.gravado('agent_versions')).toMatchObject({
      agent_id: 'ag-1', workspace_id: 'ws-do-agente', user_id: 'u1', version: 4,
    });
  });

  it('o que foi editado durante a gravação continua pendente', async () => {
    banco.responder('agents', 'update', () => {
      useAgentBuilderStore.setState((s) => ({ agent: { ...s.agent, name: 'B' } }));
      return { data: [] };
    });
    await estado().saveAgent();
    expect(estado().isDirty).toBe(true);
    expect(estado().agent.name).toBe('B');
  });

  it('versão recusada pelo banco deixa rastro no log', async () => {
    banco.responder('agent_versions', 'insert', { data: null, error: { message: 'rls' } });
    await estado().saveAgent();
    await vi.waitFor(() =>
      expect(h.erroDeLog).toHaveBeenCalledWith(
        'Falha ao gravar agent_versions',
        expect.objectContaining({ error: 'rls' }),
      ),
    );
  });
});

describe('circuit breaker em meia-abertura', () => {
  const config = {
    failure_threshold: 5, success_threshold: 3, timeout_ms: 1_000, half_open_max_calls: 3,
    monitor_window_ms: 1_000,
  };
  const abrir = (nome: string) => {
    vi.useFakeTimers();
    getCircuitBreaker(nome, config);
    for (let i = 0; i < 5; i++) recordCircuitFailure(nome);
    expect(canExecute(nome)).toBe(false);
    vi.advanceTimersByTime(1_001);
  };

  it('serviço que voltou fecha o circuito sem recarregar a página', async () => {
    abrir('voltou');
    for (let i = 0; i < 3; i++) {
      const r = await executeWithCircuitBreaker('voltou', async () => 'ok', undefined, config);
      expect(r.circuit_opened).toBe(false);
    }
    expect(getCircuitBreaker('voltou', config).state).toBe('closed');
  });

  it('limita as chamadas de teste simultâneas', () => {
    abrir('simultaneas');
    expect([1, 2, 3, 4].map(() => canExecute('simultaneas'))).toEqual([true, true, true, false]);
    recordCircuitSuccess('simultaneas');
    expect(canExecute('simultaneas')).toBe(true);
  });

  it('falha no teste reabre e espera de novo', () => {
    abrir('caiu');
    expect(canExecute('caiu')).toBe(true);
    recordCircuitFailure('caiu');
    expect(getCircuitBreaker('caiu', config).state).toBe('open');
    expect(canExecute('caiu')).toBe(false);
    vi.advanceTimersByTime(1_001);
    expect(canExecute('caiu')).toBe(true);
  });

  it('falhas espalhadas entre sucessos não abrem o circuito', () => {
    getCircuitBreaker('oscila', config);
    for (let i = 0; i < 6; i++) {
      recordCircuitFailure('oscila');
      recordCircuitSuccess('oscila');
    }
    expect(getCircuitBreaker('oscila', config).state).toBe('closed');
  });
});

describe('números sem medição', () => {
  const trace = (metadata: unknown) => ({ id: 'abcdef', metadata }) as unknown as AgentTraceRow;

  it('memória não informada não vira valor nem dispara regra', () => {
    const v = computeMetric('memory_mb', 'max', [trace({}), trace(null)]);
    expect(formatMetricValue('memory_mb', v)).toBe('sem medição');
    for (const op of ['>', '<', '>=', '<=', '=='] as const) expect(compare(v, op, 800)).toBe(false);
    expect(computeMetric('memory_mb', 'max', [trace({}), trace({ memory_mb: 900 })])).toBe(900);
  });

  it('apagar todas as regras de alerta é respeitado', () => {
    window.localStorage.clear();
    expect(loadMetricRules().length).toBeGreaterThan(0);
    saveMetricRules([]);
    expect(loadMetricRules()).toEqual([]);
  });

  it('canal de deploy desligado não conta como configurado', () => {
    const passou = (enabled: boolean) =>
      !computeReadinessScore({
        deploy_channels: [{ id: 'api', enabled }],
      } as unknown as AgentConfig).missing.some((c) => c.id === 'deploy');
    expect(passou(true)).toBe(true);
    expect(passou(false)).toBe(false);
  });

  it('audit trail segue o que o agente configurou', () => {
    const passou = (extra: object) =>
      computeReadiness({ deploy_channels: [], monitoring_kpis: [], ...extra } as unknown as AgentConfig)
        .categories.guardrails.items.find((i) => i.label === 'Audit trail ativo')?.passed;
    expect(passou({})).toBe(false);
    expect(passou({ logging_enabled: true })).toBe(true);
    const memoria = (audit_trail: boolean) => ({
      logging_enabled: true, memory_semantic: true, memory_semantic_config: { audit_trail },
    });
    expect(passou(memoria(true))).toBe(true);
    expect(passou(memoria(false))).toBe(false);
  });
});

describe('simulador E2EE', () => {
  it.each([0, 1, 60_000])('janela de %i ms não acusa falha que é do gerador', async (janela) => {
    const cenarios = generateScenarios({
      count: 20, pctInsert: 25, pctUpdate: 25, pctKeep: 25, pctConflict: 25,
      conflictWindowMs: janela,
    });
    const r = await runSimulation(cenarios, { conflictWindowMs: janela });
    expect(r.results.filter((c) => !c.pass)).toEqual([]);
  });
});
