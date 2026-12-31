/** Ações em lote: a RLS filtra sem erro, então o retorno precisa ser conferido. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const resultMock = vi.fn();
vi.mock('@/integrations/supabase/externalClient', () => {
  const chain = () => ({ in: () => ({ select: () => resultMock() }) });
  return { supabaseExternal: { from: () => ({ update: chain, delete: chain }) } };
});

import { bulkDelete, bulkUpdateStatus } from '@/lib/agentBulkActions';

beforeEach(() => resultMock.mockReset());

describe('agentBulkActions', () => {
  it('passa quando todas as linhas voltam', async () => {
    resultMock.mockResolvedValue({ data: [{ id: 'a' }, { id: 'b' }], error: null });
    await expect(bulkDelete(['a', 'b'])).resolves.toBeUndefined();
    await expect(bulkUpdateStatus(['a', 'b'], 'archived')).resolves.toBeUndefined();
  });

  it('falha quando a RLS filtra parte ou tudo', async () => {
    resultMock.mockResolvedValue({ data: [{ id: 'a' }], error: null });
    await expect(bulkDelete(['a', 'b'])).rejects.toThrow('1 de 2 agente(s) removido(s)');
    resultMock.mockResolvedValue({ data: [], error: null });
    await expect(bulkUpdateStatus(['a', 'b'], 'archived')).rejects.toThrow('0 de 2');
  });
});
