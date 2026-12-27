/**
 * Salvar o canvas nao pode apagar as etapas antes de as novas estarem gravadas,
 * e o insert precisa levar `workspace_id`/`user_id` (exigidos pela RLS, sem
 * default no banco). O mock guarda as linhas e recusa insert sem os dois.
 */
import { act, renderHook } from '@testing-library/react';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Linha = Record<string, unknown>;

const estado = vi.hoisted(() => ({
  etapas: [] as Array<Record<string, unknown>>,
  falhaInsert: false,
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/hooks/useCurrentWorkspace', () => ({ resolveWorkspaceId: vi.fn() }));
vi.mock('@/services/workflowsService', () => ({
  WORKFLOW_STEPS_CAP: 500,
  listWorkflowSummaries: vi.fn().mockResolvedValue({ data: [], total: 0 }),
}));

vi.mock('@/integrations/supabase/externalClient', () => {
  const workflows = () => {
    const resposta = { data: { workspace_id: 'ws-1' }, error: null };
    const cadeia: Record<string, unknown> = {};
    for (const m of ['update', 'eq', 'select']) cadeia[m] = () => cadeia;
    cadeia.single = () => Promise.resolve(resposta);
    cadeia.then = (ok: (v: unknown) => unknown) => Promise.resolve(resposta).then(ok);
    return cadeia;
  };
  const etapas = () => ({
    select: () => ({
      eq: () => ({
        range: async () => ({ data: estado.etapas.map((e) => ({ id: e.id })), error: null }),
        order: async () => ({ data: null, error: { message: 'timeout' } }),
      }),
    }),
    insert: async (linhas: Linha[]) => {
      if (estado.falhaInsert || linhas.some((l) => !l.workspace_id || !l.user_id)) {
        return { error: { message: 'violates row-level security policy' } };
      }
      estado.etapas.push(...linhas.map((l, i) => ({ id: `nova-${i}`, ...l })));
      return { error: null };
    },
    delete: () => ({
      eq: async () => {
        estado.etapas = [];
        return { error: null };
      },
      in: async (_coluna: string, ids: unknown[]) => {
        estado.etapas = estado.etapas.filter((e) => !ids.includes(e.id));
        return { error: null };
      },
    }),
  });
  return {
    supabaseExternal: { from: (t: string) => (t === 'workflow_steps' ? etapas() : workflows()) },
  };
});

import { useWorkflowPersistence } from '@/hooks/use-workflow-persistence';

const nos = [{ id: 'n1', type: 'executor', position: { x: 0, y: 0 }, data: { label: 'Novo' } }];

async function salvar(nodes: typeof nos) {
  const { result } = renderHook(() => useWorkflowPersistence());
  let id: string | null = null;
  await act(async () => {
    id = await result.current.saveCanvas('wf', nodes as never, [], 'wf-1');
  });
  return id;
}

beforeEach(() => {
  estado.etapas = [{ id: 'antiga', name: 'Antiga' }];
  estado.falhaInsert = false;
});

describe('saveCanvas — etapas do workflow', () => {
  it('insert que falha preserva as etapas antigas', async () => {
    estado.falhaInsert = true;

    await expect(salvar(nos)).resolves.toBeNull();

    expect(estado.etapas).toEqual([{ id: 'antiga', name: 'Antiga' }]);
  });

  it('sucesso troca as etapas, gravadas com workspace e usuário', async () => {
    await expect(salvar(nos)).resolves.toBe('wf-1');

    expect(estado.etapas).toEqual([
      expect.objectContaining({ name: 'Novo', workspace_id: 'ws-1', user_id: 'u-1' }),
    ]);
  });

  it('canvas vazio apaga as etapas antigas', async () => {
    await expect(salvar([])).resolves.toBe('wf-1');

    expect(estado.etapas).toEqual([]);
  });
});

describe('loadCanvas — leitura das etapas', () => {
  it('erro na leitura não abre um fluxo vazio', async () => {
    const { result } = renderHook(() => useWorkflowPersistence());

    await act(async () => {
      await expect(result.current.loadCanvas('wf-1')).resolves.toBeNull();
    });
    expect(toast.error).toHaveBeenCalled();
  });
});
