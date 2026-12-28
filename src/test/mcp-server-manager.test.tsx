/**
 * L03-038: adicionar/remover MCP server passa pelo registro (que carimba o
 * inquilino) e toda falha aparece na tela em vez de sumir.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MCPServerManager } from '@/components/integrations/MCPServerManager';

const registerMCPServer = vi.fn();
const removeMCPServer = vi.fn();
const listResult = vi.fn();
const toastError = vi.fn();

vi.mock('@/lib/mcp/mcpRegistry', () => ({
  registerMCPServer: (s: unknown) => registerMCPServer(s),
  removeMCPServer: (id: string) => removeMCPServer(id),
  reconnectMCPServer: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { error: (m: string) => toastError(m) } }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn() } }));
vi.mock('@/lib/supabaseExtended', () => ({
  fromTable: () => ({ select: () => ({ order: () => Promise.resolve(listResult()) }) }),
}));

const linha = {
  id: 'm1',
  name: 'GitHub',
  url: 'https://mcp.exemplo.dev',
  status: 'connected',
  tools_discovered: [],
  created_at: '',
};

async function preencherEAdicionar() {
  const user = userEvent.setup();
  render(<MCPServerManager />);
  await user.type(screen.getByPlaceholderText('Nome (ex: GitHub)'), 'GitHub');
  await user.type(screen.getByPlaceholderText('URL do MCP server'), linha.url);
  await user.click(screen.getByRole('button', { name: 'Adicionar MCP server' }));
}

describe('MCPServerManager', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listResult.mockReturnValue({ data: [], error: null });
  });

  it('adiciona pelo registro e limpa o formulário', async () => {
    registerMCPServer.mockResolvedValue({ ...linha, status: 'connected' });
    await preencherEAdicionar();

    await waitFor(() =>
      expect(registerMCPServer).toHaveBeenCalledWith({ name: 'GitHub', url: linha.url }),
    );
    expect(screen.getByPlaceholderText('Nome (ex: GitHub)')).toHaveValue('');
    expect(toastError).not.toHaveBeenCalled();
  });

  it('mostra a recusa do banco e mantém o formulário preenchido', async () => {
    registerMCPServer.mockRejectedValue({ message: 'row-level security' });
    await preencherEAdicionar();

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith('Erro ao adicionar MCP server: row-level security'),
    );
    expect(screen.getByPlaceholderText('Nome (ex: GitHub)')).toHaveValue('GitHub');
  });

  it('avisa quando o servidor é salvo mas a conexão falha', async () => {
    registerMCPServer.mockResolvedValue({ ...linha, status: 'error', error: 'Failed to fetch' });
    await preencherEAdicionar();

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        'MCP server salvo, mas a conexão falhou: Failed to fetch',
      ),
    );
  });

  it('remove pelo registro e mostra o erro quando a remoção falha', async () => {
    listResult.mockReturnValue({ data: [linha], error: null });
    removeMCPServer.mockRejectedValue(new Error('sem permissão'));
    const user = userEvent.setup();
    render(<MCPServerManager />);

    await user.click(await screen.findByRole('button', { name: 'Remover GitHub' }));

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith('Erro ao remover MCP server: sem permissão'),
    );
    expect(removeMCPServer).toHaveBeenCalledWith('m1');
  });

  it('falha de leitura não vira lista vazia', async () => {
    listResult.mockReturnValue({ data: null, error: { message: 'permission denied' } });
    render(<MCPServerManager />);

    expect(await screen.findByText(/Não foi possível carregar os MCP servers/)).toBeInTheDocument();
    expect(screen.queryByText(/Nenhum MCP server registrado/)).not.toBeInTheDocument();
    expect(toastError).toHaveBeenCalledWith('Erro ao carregar MCP servers: permission denied');
  });
});
