/** "Excluir em massa" arquiva: agente nunca é apagado, e só conta o que o banco confirmou. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const banco = vi.hoisted(() => ({
  status: new Map<string, string>(),
  semPermissao: new Set<string>(),
  apagou: false,
}));

vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getUser: vi.fn() } } }));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: () => ({
      delete: () => {
        banco.apagou = true;
        return { in: async () => ({ error: null }), eq: async () => ({ error: null }) };
      },
      update: (linha: { status: string }) => ({
        eq: (_coluna: string, id: string) => ({
          select: async () => {
            // RLS: a linha alheia é filtrada, sem erro.
            if (banco.semPermissao.has(id)) return { data: [], error: null };
            banco.status.set(id, linha.status);
            return { data: [{ id }], error: null };
          },
        }),
      }),
    }),
  },
}));

import { bulkDelete } from '@/lib/agentBulkActions';

beforeEach(() => {
  banco.status.clear();
  banco.semPermissao.clear();
  banco.apagou = false;
});

describe('bulkDelete', () => {
  it('arquiva todos e não apaga nenhum', async () => {
    await bulkDelete(['a1', 'a2']);
    expect([...banco.status]).toEqual([
      ['a1', 'archived'],
      ['a2', 'archived'],
    ]);
    expect(banco.apagou).toBe(false);
  });

  it('agente sem permissão vira erro com a contagem real', async () => {
    banco.semPermissao.add('a2');
    await expect(bulkDelete(['a1', 'a2', 'a3'])).rejects.toThrow('2 de 3 agente(s) arquivado(s)');
  });
});
