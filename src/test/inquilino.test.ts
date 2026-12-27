import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUser = vi.fn();
const getWorkspaceId = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: () => getUser() } },
}));
vi.mock('@/lib/agentService', () => ({ getWorkspaceId: () => getWorkspaceId() }));

import { carimboDoInquilino } from '@/lib/inquilino';

describe('carimboDoInquilino', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    getWorkspaceId.mockResolvedValue('ws-ativo');
  });

  it('usa o workspace ativo e o usuário logado', async () => {
    await expect(carimboDoInquilino()).resolves.toEqual({
      workspace_id: 'ws-ativo',
      user_id: 'u1',
    });
  });

  it('o workspace do registro pai vence o ativo', async () => {
    await expect(carimboDoInquilino('ws-pai')).resolves.toEqual({
      workspace_id: 'ws-pai',
      user_id: 'u1',
    });
    expect(getWorkspaceId).not.toHaveBeenCalled();
  });

  it('sem sessão, falha com motivo em vez de gravar sem dono', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    await expect(carimboDoInquilino()).rejects.toThrow('Sessão expirada');
  });
});
