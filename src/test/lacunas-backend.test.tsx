/**
 * Cobre as quatro últimas tabelas que o schema declarava sem nenhuma tela
 * (medido em 17/12/2026): `workflow_step_runs`, `knowledge_relations`,
 * `agent_permissions` e `eval_runs`.
 *
 * O que cada teste protege: que a tela distinga tabela ausente de tabela vazia
 * (o drift de `ESTADO-ATUAL.md` §3 passava por sistema saudável), e que os
 * cálculos derivados (`passoFalhou`, `mediaDosScores`, `rotuloEntidade`) não
 * inventem número a partir de jsonb livre.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const WS = '22222222-2222-2222-2222-222222222222';

const mocks = vi.hoisted(() => {
  const terminal = { data: null as unknown, error: null as unknown };
  const builder: Record<string, unknown> = {};
  const metodos = ['select', 'eq', 'in', 'order', 'limit'];
  for (const m of metodos) builder[m] = vi.fn(() => builder);
  (builder as { then: unknown }).then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve({ ...terminal }).then(resolve);
  const from = vi.fn((_tabela: string) => builder);
  return { from, rpc: vi.fn(), builder, terminal, metodos };
});

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { from: mocks.from, rpc: mocks.rpc },
}));

vi.mock('@/hooks/use-data', () => ({
  useWorkspaceId: () => ({ data: WS, isLoading: false }),
}));

import {
  listarAmostrasDeMetrica,
  listarEntidadesPorId,
  listarPassosExecucao,
  listarPermissoesDeAgente,
  listarRelacoesSemanticas,
  mediaDosScores,
  passoFalhou,
  rotuloEntidade,
  type EntidadeSemantica,
  type PassoDeExecucao,
} from '@/services/backendGapsService';
import { WorkflowStepRunsPanel } from '@/components/workflows/WorkflowStepRunsPanel';
import { SemanticRelationsPanel } from '@/components/knowledge/SemanticRelationsPanel';
import { AgentPermissionsPanel } from '@/components/rbac/AgentPermissionsPanel';
import { MetricSamplesPanel } from '@/components/evaluations/MetricSamplesPanel';

function responder(data: unknown, error: unknown = null) {
  mocks.terminal.data = data;
  mocks.terminal.error = error;
}

function renderizar(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const passo = (over: Partial<PassoDeExecucao> = {}): PassoDeExecucao => ({
  id: 'p1',
  workflow_run_id: 'aaaaaaaa-0000-0000-0000-000000000000',
  workflow_step_id: 'bbbbbbbb-0000-0000-0000-000000000000',
  step_order: 1,
  status: 'completed',
  latency_ms: 120,
  tokens_used: 300,
  cost_usd: 0.0012,
  error: null,
  started_at: '2026-12-17T01:00:00Z',
  completed_at: '2026-12-17T01:00:02Z',
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  for (const m of mocks.metodos) {
    (mocks.builder[m] as ReturnType<typeof vi.fn>).mockImplementation(() => mocks.builder);
  }
  responder([], null);
});

describe('backendGapsService — disponibilidade', () => {
  it('marca ausente quando a tabela não existe (42P01) e não estoura', async () => {
    responder(null, { code: '42P01', message: 'relation does not exist' });
    const r = await listarPassosExecucao(WS);
    expect(r).toEqual({ objeto: 'workflow_step_runs', disponibilidade: 'ausente', linhas: [] });
  });

  it('marca sem_permissao quando a RLS barra (42501)', async () => {
    responder(null, { code: '42501', message: 'permission denied' });
    const r = await listarPermissoesDeAgente(WS);
    expect(r.disponibilidade).toBe('sem_permissao');
    expect(r.linhas).toEqual([]);
  });

  it('estoura erro de infraestrutura em vez de fingir tabela vazia', async () => {
    responder(null, { code: '08006', message: 'connection failure' });
    await expect(listarAmostrasDeMetrica(WS)).rejects.toMatchObject({ code: '08006' });
  });

  it('escopa a leitura por workspace', async () => {
    await listarPermissoesDeAgente(WS);
    expect(mocks.from).toHaveBeenCalledWith('agent_permissions');
    expect(mocks.builder.eq).toHaveBeenCalledWith('workspace_id', WS);
  });

  it('filtra por execução quando runId é informado', async () => {
    await listarPassosExecucao(WS, 'run-7');
    expect(mocks.builder.eq).toHaveBeenCalledWith('workflow_run_id', 'run-7');
    expect(mocks.builder.order).toHaveBeenCalledWith('step_order', { ascending: true });
  });

  it('filtra por tipo de relação só quando pedido', async () => {
    await listarRelacoesSemanticas(WS);
    expect(mocks.builder.eq).toHaveBeenCalledTimes(1);
    vi.clearAllMocks();
    for (const m of mocks.metodos) {
      (mocks.builder[m] as ReturnType<typeof vi.fn>).mockImplementation(() => mocks.builder);
    }
    await listarRelacoesSemanticas(WS, 'cita');
    expect(mocks.builder.eq).toHaveBeenCalledWith('relation_type', 'cita');
  });

  it('não consulta entidades quando não há id para buscar', async () => {
    const r = await listarEntidadesPorId(WS, []);
    expect(mocks.from).not.toHaveBeenCalled();
    expect(r.disponibilidade).toBe('ok');
  });

  it('deduplica os ids das entidades antes de consultar', async () => {
    await listarEntidadesPorId(WS, ['a', 'a', 'b', '']);
    expect(mocks.builder.in).toHaveBeenCalledWith('id', ['a', 'b']);
  });
});

describe('cálculos derivados', () => {
  it('passoFalhou considera erro e status de falha', () => {
    expect(passoFalhou(passo())).toBe(false);
    expect(passoFalhou(passo({ error: 'boom' }))).toBe(true);
    expect(passoFalhou(passo({ status: 'FAILED' }))).toBe(true);
    expect(passoFalhou(passo({ status: 'timeout' }))).toBe(true);
    expect(passoFalhou(passo({ status: null }))).toBe(false);
  });

  it('mediaDosScores aceita número, lista e objeto; recusa o resto', () => {
    expect(mediaDosScores(0.5)).toBe(0.5);
    expect(mediaDosScores([1, 0])).toBe(0.5);
    expect(mediaDosScores({ a: 1, b: 0 })).toBe(0.5);
    expect(mediaDosScores({ a: 1, texto: 'x' })).toBe(1);
    expect(mediaDosScores('0.9')).toBeNull();
    expect(mediaDosScores(null)).toBeNull();
    expect(mediaDosScores([])).toBeNull();
    expect(mediaDosScores([Number.NaN])).toBeNull();
  });

  it('rotuloEntidade usa nome quando conhece a entidade e id curto quando não', () => {
    const e: EntidadeSemantica = {
      id: 'ffffffff-1111-2222-3333-444444444444',
      name: 'Contrato',
      entity_type: 'documento',
      importance_score: 1,
    };
    const porId = new Map([[e.id, e]]);
    expect(rotuloEntidade(e.id, porId)).toBe('Contrato (documento)');
    expect(rotuloEntidade('abcdef1234567890', porId)).toBe('abcdef12…');
    expect(rotuloEntidade(null, porId)).toBe('sem origem');
  });
});

describe('painéis', () => {
  it('WorkflowStepRunsPanel: tabela ausente não vira "nenhum registro"', async () => {
    responder(null, { code: '42P01', message: 'relation does not exist' });
    renderizar(<WorkflowStepRunsPanel />);
    await waitFor(() =>
      expect(screen.getByText(/não existe no banco em que o app está apontado/)).toBeInTheDocument(),
    );
    expect(screen.getByText('workflow_step_runs')).toBeInTheDocument();
  });

  it('WorkflowStepRunsPanel: conta os passos com falha', async () => {
    responder([passo(), passo({ id: 'p2', step_order: 2, status: 'failed', error: 'timeout' })]);
    renderizar(<WorkflowStepRunsPanel />);
    await waitFor(() => expect(screen.getByText('1 com falha')).toBeInTheDocument());
    expect(screen.getByText(/Passo 1/)).toBeInTheDocument();
  });

  it('AgentPermissionsPanel: vazio diz que o acesso está todo por papel', async () => {
    responder([]);
    renderizar(<AgentPermissionsPanel />);
    await waitFor(() =>
      expect(screen.getByText(/Nenhuma concessão direta sobre agente/)).toBeInTheDocument(),
    );
  });

  it('AgentPermissionsPanel: sem permissão de leitura não é lista vazia', async () => {
    responder(null, { code: '42501', message: 'permission denied' });
    renderizar(<AgentPermissionsPanel />);
    await waitFor(() =>
      expect(screen.getByText(/Sem permissão para ler/)).toBeInTheDocument(),
    );
  });

  it('MetricSamplesPanel: mostra média e marca amostra sem score numérico', async () => {
    responder([
      {
        id: 'e1',
        agent_id: null,
        metric_type: 'fidelidade',
        sample_count: 3,
        scores: [1, 1, 0.4],
        created_at: '2026-12-17T01:00:00Z',
      },
      {
        id: 'e2',
        agent_id: null,
        metric_type: 'tom',
        sample_count: 1,
        scores: 'inconclusivo',
        created_at: '2026-12-17T01:00:00Z',
      },
    ]);
    renderizar(<MetricSamplesPanel />);
    await waitFor(() => expect(screen.getByText('média 0.800')).toBeInTheDocument());
    expect(screen.getByText('sem score numérico')).toBeInTheDocument();
    expect(screen.getByText(/1 amostra ·/)).toBeInTheDocument();
  });

  it('SemanticRelationsPanel: resolve nome das entidades das duas pontas', async () => {
    const relacoes = [
      {
        id: 'r1',
        relation_type: 'cita',
        source_id: 'aaaa1111-0000-0000-0000-000000000000',
        target_id: 'bbbb2222-0000-0000-0000-000000000000',
        strength: 0.9,
        created_at: null,
      },
    ];
    const entidades = [
      {
        id: 'aaaa1111-0000-0000-0000-000000000000',
        name: 'Política de férias',
        entity_type: 'documento',
        importance_score: 1,
      },
      {
        id: 'bbbb2222-0000-0000-0000-000000000000',
        name: 'RH',
        entity_type: 'área',
        importance_score: 1,
      },
    ];
    mocks.from.mockImplementation((tabela: string) => {
      responder(tabela === 'knowledge_entities' ? entidades : relacoes);
      return mocks.builder;
    });
    renderizar(<SemanticRelationsPanel />);
    await waitFor(() =>
      expect(
        screen.getByText('Política de férias (documento) → RH (área)'),
      ).toBeInTheDocument(),
    );
  });
});
