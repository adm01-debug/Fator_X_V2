/**
 * Etapa 256 — a listagem de workflows e a contagem de passos.
 *
 * A mesma pergunta ("quais workflows, e quantos passos cada um") era
 * respondida por três cópias: duas no service e uma no hook. Cada cópia
 * baixava os passos de TODOS os workflows com um `.in()` do tamanho da tabela
 * — o mesmo 414 da etapa 255, e três lugares para a próxima regra divergir.
 * A consolidação tem de: paginar, pedir passos só da página e trazer a
 * contagem do banco.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const { fromMock } = vi.hoisted(() => ({ fromMock: vi.fn() }));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { from: fromMock },
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: vi.fn() } },
}));
vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { listWorkflows, listWorkflowSummaries } from '@/services/workflowsService';

/** Builder genérico encadeável que resolve no `await` (thenable). */
function builder(resultado: { data: unknown; error: unknown; count?: number }) {
  const b: Record<string, unknown> = {};
  const devolve = () => b;
  for (const m of ['select', 'eq', 'in', 'order', 'single']) b[m] = vi.fn(devolve);
  b.range = vi.fn(() => Promise.resolve(resultado));
  b.then = (res: (v: unknown) => unknown) => Promise.resolve(resultado).then(res);
  return b as unknown as {
    range: ReturnType<typeof vi.fn>;
    select: ReturnType<typeof vi.fn>;
    in: ReturnType<typeof vi.fn>;
  };
}

beforeEach(() => {
  fromMock.mockReset();
});

describe('listWorkflows', () => {
  it('pagina a listagem e pede passos só dos workflows da página', async () => {
    const wf = {
      id: 'w1',
      name: 'A',
      config: { nodes: [], edges: [] },
      status: 'draft',
      version: 1,
      workspace_id: 'ws',
      created_by: 'u',
      created_at: '',
      updated_at: '',
      description: '',
    };
    const workflowsBuilder = builder({ data: [wf], error: null, count: 120 });
    const stepsBuilder = builder({ data: [], error: null });

    fromMock.mockImplementation((tabela: string) =>
      tabela === 'workflows' ? workflowsBuilder : stepsBuilder,
    );

    const { data, total } = await listWorkflows(10, 20);

    expect(workflowsBuilder.range).toHaveBeenCalledWith(20, 29);
    expect(total).toBe(120);
    expect(data).toHaveLength(1);
    expect((stepsBuilder.in as ReturnType<typeof vi.fn>).mock.calls[0][1]).toEqual(['w1']);
  });
});

describe('listWorkflowSummaries', () => {
  it('conta passos pelo banco, sem baixar uma linha por passo', async () => {
    const b = builder({
      data: [
        {
          id: 'w1',
          name: 'A',
          status: 'draft',
          created_at: '2026-01-01',
          workflow_steps: [{ count: 7 }],
        },
      ],
      error: null,
      count: 1,
    });
    fromMock.mockReturnValue(b);

    const { data } = await listWorkflowSummaries();

    expect(data[0].step_count).toBe(7);
    expect(b.select.mock.calls[0][0]).toContain('workflow_steps(count)');
    expect(b.range).toHaveBeenCalledWith(0, 49);
  });

  it('só inclui config quando pedido (o grafo é payload grande)', async () => {
    const b = builder({ data: [], error: null, count: 0 });
    fromMock.mockReturnValue(b);

    await listWorkflowSummaries();
    expect(b.select.mock.calls[0][0]).not.toContain('config');

    await listWorkflowSummaries(50, 0, true);
    expect(b.select.mock.calls[1][0]).toContain('config');
  });

  it('workflow sem passos conta 0, não quebra', async () => {
    const b = builder({
      data: [{ id: 'w2', name: 'B', status: null, created_at: null }],
      error: null,
      count: 1,
    });
    fromMock.mockReturnValue(b);

    const { data } = await listWorkflowSummaries();

    expect(data[0].step_count).toBe(0);
  });
});
