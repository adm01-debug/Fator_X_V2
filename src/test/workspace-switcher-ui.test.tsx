import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WorkspaceSwitcher } from '@/components/shared/WorkspaceSwitcher';

let workspaces: Array<{ id: string; name: string }> = [];

vi.mock('@/lib/agentService', () => ({
  listUserWorkspaces: vi.fn(() => Promise.resolve(workspaces)),
  getWorkspaceId: vi.fn(() => Promise.resolve(workspaces[0]?.id ?? '')),
  setActiveWorkspace: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

function renderSwitcher() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <WorkspaceSwitcher />
    </QueryClientProvider>,
  );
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
    const { container } = renderSwitcher();
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
  });
});
