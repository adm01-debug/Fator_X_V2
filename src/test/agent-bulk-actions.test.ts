/** Ações em lote: a RLS filtra sem erro, então o retorno precisa ser conferido. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const resultMock = vi.fn();
const archiveMock = vi.fn();
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: () => ({ update: () => ({ in: () => ({ select: () => resultMock() }) }) }),
  },
}));
vi.mock('@/services/agentsService', () => ({ archiveAgent: (id: string) => archiveMock(id) }));

import { bulkDelete, bulkUpdateStatus } from '@/lib/agentBulkActions';

beforeEach(() => {
  resultMock.mockReset();
  archiveMock.mockReset();
});

describe('agentBulkActions', () => {
  it('passa quando todas as linhas voltam', async () => {
    resultMock.mockResolvedValue({ data: [{ id: 'a' }, { id: 'b' }], error: null });
    archiveMock.mockResolvedValue(undefined);
    await expect(bulkUpdateStatus(['a', 'b'], 'archived')).resolves.toBeUndefined();
    await expect(bulkDelete(['a', 'b'])).resolves.toBeUndefined();
    expect(archiveMock.mock.calls).toEqual([['a'], ['b']]);
  });

  it('falha quando a RLS filtra parte ou tudo', async () => {
    resultMock.mockResolvedValue({ data: [], error: null });
    await expect(bulkUpdateStatus(['a', 'b'], 'archived')).rejects.toThrow('0 de 2');
    archiveMock.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('sem permissão'));
    await expect(bulkDelete(['a', 'b'])).rejects.toThrow(
      '1 de 2 agente(s) arquivado(s). sem permissão',
    );
  });
});
