import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * `saveWorkflow` dizia "salvo" com as etapas perdidas: o erro do delete era
 * descartado e o do insert só ia para o log. Este teste trava os dois.
 */
const fromTable = vi.fn();
const externalFrom = vi.fn();
const getUser = vi.fn();

vi.mock('@/lib/supabaseExtended', () => ({ fromTable: (...a: unknown[]) => fromTable(...a) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: () => getUser() } },
}));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { from: (...a: unknown[]) => externalFrom(...a) },
}));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/tracing', () => ({
  withTrace: (_n: string, fn: () => unknown) => fn(),
}));

/** `from('workflows').upsert(...).select().single()` → sucesso. */
function workflowsUpsertOk() {
  return {
    upsert: () => ({
      select: () => ({ single: async () => ({ data: { id: 'wf-1', name: 'x' }, error: null }) }),
    }),
    select: () => ({
      eq: () => ({ order: async () => ({ data: [], error: null }) }),
    }),
  };
}

/** Erro no formato que o supabase-js devolve em `{ error }`. */
type ErroSimulado = { message: string } | null;

/** `supabaseExternal.from('workflow_steps')` com erro escolhido no delete ou no insert. */
function stepsTable({
  delErr = null,
  insErr = null,
}: { delErr?: ErroSimulado; insErr?: ErroSimulado } = {}) {
  return {
    delete: () => ({ eq: async () => ({ error: delErr }) }),
    insert: async () => ({ error: insErr }),
  };
}

describe('saveWorkflow — falha nas etapas não pode virar sucesso', () => {
  beforeEach(() => {
    vi.resetModules();
    fromTable.mockReset();
    externalFrom.mockReset();
    getUser.mockReset();
    getUser.mockResolvedValue({ data: { user: { id: 'u-1' } } });
    externalFrom.mockImplementation(() => workflowsUpsertOk());
  });

  it('erro no delete das etapas antigas é propagado', async () => {
    fromTable.mockImplementation(() => stepsTable({ delErr: { message: 'RLS recusou o delete' } }));
    const { saveWorkflow } = await import('@/services/workflowsService');
    await expect(
      saveWorkflow({
        name: 'wf',
        nodes: [{ id: 'n1', type: 'executor', position: { x: 0, y: 0 }, data: {} }],
      }),
    ).rejects.toMatchObject({ message: 'RLS recusou o delete' });
  });

  it('erro no insert das novas etapas é propagado', async () => {
    fromTable.mockImplementation(() => stepsTable({ insErr: { message: 'RLS recusou o insert' } }));
    const { saveWorkflow } = await import('@/services/workflowsService');
    await expect(
      saveWorkflow({
        name: 'wf',
        nodes: [{ id: 'n1', type: 'executor', position: { x: 0, y: 0 }, data: {} }],
      }),
    ).rejects.toMatchObject({ message: 'RLS recusou o insert' });
  });

  it('sem etapas nenhuma, o insert não é chamado e o salvamento conclui', async () => {
    const tabela = stepsTable();
    const insert = vi.fn(async () => ({ error: null }));
    fromTable.mockImplementation(() => ({ ...tabela, insert }));
    const { saveWorkflow } = await import('@/services/workflowsService');
    await expect(saveWorkflow({ name: 'wf', nodes: [] })).resolves.toMatchObject({ id: 'wf-1' });
    expect(insert).not.toHaveBeenCalled();
  });

  it('caminho feliz conclui sem lançar', async () => {
    fromTable.mockImplementation(() => stepsTable());
    const { saveWorkflow } = await import('@/services/workflowsService');
    await expect(
      saveWorkflow({
        name: 'wf',
        nodes: [{ id: 'n1', type: 'executor', position: { x: 0, y: 0 }, data: {} }],
      }),
    ).resolves.toMatchObject({ id: 'wf-1' });
  });
});
