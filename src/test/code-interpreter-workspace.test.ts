/**
 * L01-109: a RLS `code_executions_member_insert` recusa linha sem workspace_id.
 * O serviço tem de mandar o workspace ativo quando a tela não informa nenhum.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const invoke = vi.fn();
const getWorkspaceId = vi.fn();

vi.mock('@/lib/agentService', () => ({ getWorkspaceId: () => getWorkspaceId() }));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke: (...args: unknown[]) => invoke(...args) } },
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) },
  },
}));

import { codeInterpreterService } from '@/services/codeInterpreterService';

describe('codeInterpreterService — workspace_id', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    getWorkspaceId.mockResolvedValue('ws-ativo');
    invoke.mockResolvedValue({ data: {}, error: null });
  });

  it('execute envia o workspace ativo', async () => {
    await codeInterpreterService.execute('python', 'print(1)');
    expect(invoke).toHaveBeenCalledWith('code-interpreter-execute', {
      body: { runtime: 'python', code: 'print(1)', workspace_id: 'ws-ativo' },
    });
  });

  it('execute respeita o workspace informado', async () => {
    await codeInterpreterService.execute('python', 'print(1)', 'ws-dado');
    expect(invoke.mock.calls[0][1].body.workspace_id).toBe('ws-dado');
    expect(getWorkspaceId).not.toHaveBeenCalled();
  });

  it('streamExecute envia o workspace ativo', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      body: { getReader: () => ({ read: async () => ({ done: true, value: undefined }) }) },
    });
    vi.stubGlobal('fetch', fetchMock);

    await codeInterpreterService.streamExecute('node', '1', () => {});

    expect(JSON.parse(fetchMock.mock.calls[0][1].body).workspace_id).toBe('ws-ativo');
  });
});
