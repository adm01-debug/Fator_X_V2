/**
 * O merge de memórias duplicadas apagava sem deixar registro. Agora o registro vem
 * antes, e sem ele nada é apagado.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({
  ordem: [] as string[],
  eventos: [] as unknown[],
  erroDoLog: null as null | { message: string },
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) } },
}));
vi.mock('@/lib/agentService', () => ({ getWorkspaceId: async () => 'ws-ativo' }));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (tabela: string) => ({
      select: () => ({
        in: () => ({
          limit: async () => ({
            data: [
              { id: 'd1', workspace_id: 'ws-a' },
              { id: 'd2', workspace_id: null },
            ],
            error: null,
          }),
        }),
      }),
      insert: async (linhas: unknown[]) => {
        estado.ordem.push(`insert:${tabela}`);
        estado.eventos.push(...linhas);
        return { error: estado.erroDoLog };
      },
      delete: () => ({
        in: async () => {
          estado.ordem.push(`delete:${tabela}`);
          return { error: null };
        },
      }),
    }),
  },
}));

import { mergeEntitiesManually } from '@/services/entityResolutionService';

const merge = () =>
  mergeEntitiesManually({ canonicalId: 'c', canonicalContent: 'x', duplicateIds: ['d1', 'd2'] });

beforeEach(() => {
  estado.ordem = [];
  estado.eventos = [];
  estado.erroDoLog = null;
});

describe('merge de memórias', () => {
  it('registra em audit_events, por workspace, antes de apagar', async () => {
    await merge();
    expect(estado.ordem).toEqual(['insert:audit_events', 'delete:agent_memories']);
    expect(estado.eventos).toMatchObject([
      { workspace_id: 'ws-a', user_id: 'u1', resource_id: 'c', metadata: { deleted_ids: ['d1'] } },
      { workspace_id: 'ws-ativo', metadata: { deleted_ids: ['d2'] } },
    ]);
  });

  it('não apaga nada se o registro falhar', async () => {
    estado.erroDoLog = { message: 'rls' };
    await expect(merge()).rejects.toThrow(/registrar o log/);
    expect(estado.ordem).toEqual(['insert:audit_events']);
  });
});
