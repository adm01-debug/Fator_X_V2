import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.fn();

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { rpc: (...a: unknown[]) => rpc(...a) },
}));

import { suspendVendor, reactivateVendor } from '@/services/vendorRiskService';

describe('etapa 194 — suspender/reativar fornecedor', () => {
  beforeEach(() => rpc.mockReset());

  it('suspende chamando a RPC com o motivo', async () => {
    rpc.mockResolvedValue({ error: null });
    await suspendVendor('v-1', 'fraude fiscal');
    expect(rpc).toHaveBeenCalledWith('suspend_vendor', {
      p_vendor_id: 'v-1',
      p_reason: 'fraude fiscal',
    });
  });

  it('reativa chamando a RPC de reativação', async () => {
    rpc.mockResolvedValue({ error: null });
    await reactivateVendor('v-1');
    expect(rpc).toHaveBeenCalledWith('reactivate_vendor', {
      p_vendor_id: 'v-1',
      p_notes: undefined,
    });
  });

  it('propaga o erro quando o banco recusa (ex.: não admin)', async () => {
    rpc.mockResolvedValue({ error: { message: 'forbidden: workspace admin required' } });
    await expect(suspendVendor('v-1', 'x')).rejects.toMatchObject({
      message: 'forbidden: workspace admin required',
    });
  });
});
