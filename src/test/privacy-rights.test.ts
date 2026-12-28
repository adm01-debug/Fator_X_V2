import { describe, it, expect, vi, beforeEach } from 'vitest';

const invoke = vi.fn();

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke: (...args: unknown[]) => invoke(...args) } },
}));

import { deleteMyData, requestDeletion, anonymizeMyData } from '@/services/lgpdService';

function lastAction() {
  const call = invoke.mock.calls[invoke.mock.calls.length - 1];
  return (call?.[1] as { body: { action: string } }).body.action;
}

describe('lgpdService - direitos do titular', () => {
  beforeEach(() => {
    invoke.mockReset();
  });

  it('requestDeletion apenas registra o pedido, sem apagar dados', async () => {
    invoke.mockResolvedValue({ data: { request_id: 'abc', status: 'pending', items_deleted: 0 } });
    await requestDeletion('memories', 'teste');
    expect(lastAction()).toBe('request_deletion');
  });

  it('deleteMyData executa a exclusao de verdade', async () => {
    invoke.mockResolvedValue({
      data: { request_id: null, deleted: { memories: 3 }, items_deleted: 3 },
    });
    const result = await deleteMyData('memories');
    expect(lastAction()).toBe('delete_data');
    expect(result.items_deleted).toBe(3);
  });

  it('anonymizeMyData usa a acao anonymize com escopo all', async () => {
    invoke.mockResolvedValue({ data: { status: 'anonymized', ref: 'deadbeef', anonymized: {} } });
    await anonymizeMyData();
    expect(lastAction()).toBe('anonymize');
  });

  it('propaga o erro da edge em vez de devolver resultado vazio', async () => {
    invoke.mockResolvedValue({ error: new Error('edge falhou') });
    await expect(deleteMyData('all')).rejects.toThrow('edge falhou');
  });
});
