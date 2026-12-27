import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WorkspaceSwitcher } from '@/components/shared/WorkspaceSwitcher';
import { listUserWorkspaces } from '@/lib/agentService';

let workspaces: Array<{ id: string; name: string }> = [];

vi.mock('@/lib/agentService', () => ({
  listUserWorkspaces: vi.fn(() => Promise.resolve(workspaces)),
  getWorkspaceId: vi.fn(() => Promise.resolve(workspaces[0]?.id ?? '')),
  setActiveWorkspace: vi.fn(),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

function renderSwitcher(
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  const tela = render(
    <QueryClientProvider client={client}>
      <WorkspaceSwitcher />
    </QueryClientProvider>,
  );
  return { ...tela, client };
}

describe('WorkspaceSwitcher', () => {
  beforeEach(() => {
    workspaces = [];
  });

  it('mostra o workspace ativo mesmo com um unico vinculo', async () => {
    workspaces = [{ id: 'w1', name: 'Aurora' }];
    renderSwitcher();
    expect(await screen.findByLabelText('Workspace ativo: Aurora')).toBeInTheDocument();
  });

  it('anuncia que o workspace pode ser trocado quando ha mais de um', async () => {
    workspaces = [
      { id: 'w1', name: 'Aurora' },
      { id: 'w2', name: 'Boreal' },
    ];
    renderSwitcher();
    expect(
      await screen.findByLabelText('Workspace ativo: Aurora. Trocar workspace'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Trocar workspace/ })).toBeInTheDocument();
  });

  it('nao renderiza nada sem workspace', async () => {
    const { container, client } = renderSwitcher();
    // Vazio porque a resposta chegou vazia, não porque ainda está carregando.
    await waitFor(() => expect(client.getQueryState(['user-workspaces'])?.status).toBe('success'));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(container).toBeEmptyDOMElement();
  });

  it('falha ao recarregar avisa em vez de mostrar o workspace antigo, e tenta de novo', async () => {
    workspaces = [{ id: 'w1', name: 'Aurora' }];
    const { client } = renderSwitcher();
    await screen.findByLabelText('Workspace ativo: Aurora');

    vi.mocked(listUserWorkspaces).mockRejectedValueOnce(new Error('rede caiu'));
    void client.invalidateQueries({ queryKey: ['user-workspaces'] });
    const aviso = await screen.findByRole('button', { name: /Falha ao carregar workspaces/ });

    fireEvent.click(aviso);
    expect(await screen.findByLabelText('Workspace ativo: Aurora')).toBeInTheDocument();
  });
});
