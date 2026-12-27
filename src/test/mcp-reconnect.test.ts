/**
 * Etapa 274 do `docs/qa/04-PLANO.md` — `reconnectMCPServer`.
 *
 * O defeito de produto era o servidor inserido pela tela ficar com
 * `status: 'disconnected'` e `tools_discovered: []` para sempre, porque so o
 * insert existia. Estes dois casos travam o contrato do reconnect:
 *  - connect resolvendo grava `connected` e a lista de tools;
 *  - connect rejeitando (host sem CORS, servidor fora) grava `error` com a
 *    mensagem, em vez de deixar a excecao subir e deixar o status antigo.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const connectMock = vi.fn();
const updateEq = vi.fn(() => Promise.resolve({ error: null }));
const update = vi.fn(() => ({ eq: updateEq }));
const single = vi.fn();
const selectEq = vi.fn(() => ({ single }));
const select = vi.fn(() => ({ eq: selectEq }));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { from: () => ({ select, update }) },
}));

vi.mock('@/lib/mcp/mcpClient', () => ({
  NexusMCPClient: class {
    connect = connectMock;
    callTool = vi.fn();
  },
}));

describe('reconnectMCPServer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    selectEq.mockReturnValue({ single });
    single.mockResolvedValue({ data: { url: 'https://mcp.example.com/mcp' }, error: null });
  });

  it('grava connected e as tools quando o connect resolve', async () => {
    const tools = [{ name: 'buscar', description: 'Busca' }];
    connectMock.mockResolvedValue({ tools, resources: [] });

    const { reconnectMCPServer } = await import('@/lib/mcp/mcpRegistry');
    await reconnectMCPServer('srv-1');

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'connected', error: null, tools_discovered: tools }),
    );
    expect(updateEq).toHaveBeenCalledWith('id', 'srv-1');
  });

  it('grava error com a mensagem quando o connect rejeita', async () => {
    connectMock.mockRejectedValue(new Error('Failed to fetch'));

    const { reconnectMCPServer } = await import('@/lib/mcp/mcpRegistry');
    await reconnectMCPServer('srv-2');

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'error', error: 'Failed to fetch' }),
    );
  });
});
