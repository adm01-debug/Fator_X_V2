/**
 * A busca semântica é chamada fora do React Query (SearchPage, RAGModule, mutação),
 * então um 503 de cold start chegava direto na tela. Agora repete antes de falhar.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke } },
}));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

import { semanticSearch } from '@/services/searchService';

beforeEach(() => invoke.mockReset());

describe('semanticSearch — falha transitória', () => {
  it('repete após 503 e devolve o resultado', async () => {
    invoke
      .mockResolvedValueOnce({ data: null, error: new Error('503') })
      .mockResolvedValue({ data: { results: [], cached: false, total: 3 }, error: null });

    await expect(semanticSearch('contrato')).resolves.toMatchObject({ total: 3 });
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('erro que não é transitório sobe na primeira tentativa', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('consulta inválida') });

    await expect(semanticSearch('contrato')).rejects.toThrow('consulta inválida');
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});
