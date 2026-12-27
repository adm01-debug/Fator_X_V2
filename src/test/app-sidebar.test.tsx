import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SidebarProvider } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/layout/AppSidebar';

// Mock auth context
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { email: 'test@test.com' },
    signOut: vi.fn(),
  }),
}));

// O sidebar filtra itens por permissao (filtrarMenuVisivel): sem o mock o menu
// ficaria vazio em teste e o usuario admin veria menos itens do que ve em producao.
vi.mock('@/hooks/useRBAC', () => ({
  useRBAC: () => ({
    can: () => true,
    isAtLeast: () => true,
    role: 'admin',
    permissions: new Set(),
    loading: false,
    error: null,
    isAdmin: true,
  }),
}));

// Mock agentService
vi.mock('@/lib/agentService', () => ({
  getWorkspaceInfo: () =>
    Promise.resolve({
      name: 'Test WS',
      plan: 'free',
      maxAgents: 5,
      agentCount: 2,
      userName: 'Test User',
      email: 'test@test.com',
    }),
}));

function renderSidebar(route = '/') {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <SidebarProvider defaultOpen={true}>
        <AppSidebar />
      </SidebarProvider>
    </MemoryRouter>,
  );
}

describe('AppSidebar', () => {
  it('renders all section labels', () => {
    renderSidebar();
    expect(screen.getByText('Geral')).toBeInTheDocument();
    expect(screen.getByText('Desenvolvimento')).toBeInTheDocument();
    expect(screen.getByText('Operações')).toBeInTheDocument();
    expect(screen.getByText('Administração')).toBeInTheDocument();
  });

  it('renders navigation items', () => {
    renderSidebar();
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Agentes')).toBeInTheDocument();
    expect(screen.getByText('Configurações')).toBeInTheDocument();
  });

  it('expõe o módulo de RBAC no menu (etapa 284)', () => {
    renderSidebar();
    expect(screen.getByRole('link', { name: 'Papéis' })).toHaveAttribute('href', '/rbac/roles');
    expect(screen.getByRole('link', { name: 'Permissões' })).toHaveAttribute(
      'href',
      '/rbac/permissions',
    );
  });

  it('renders the brand name', () => {
    renderSidebar();
    // Brand renders as "Fator" + a highlighted "X" inside a span labelled "Fator X".
    expect(screen.getByLabelText('Fator X')).toBeInTheDocument();
  });

  it('renders the collapse button with aria-label', () => {
    renderSidebar();
    expect(screen.getByLabelText('Recolher sidebar')).toBeInTheDocument();
  });

  it('renders workspace info', async () => {
    renderSidebar();
    // Footer shows the workspace usage card ("Vazão do Workspace") with a
    // plan badge and an agent-usage progress bar.
    expect(screen.getByText('Vazão do Workspace')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    // O que vem de `getWorkspaceInfo`: plano, 2 de 5 agentes (40%) e o limite.
    expect(await screen.findByText('Free')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Uso de agentes' })).toHaveAttribute(
      'aria-valuenow',
      '40',
    );
    expect(screen.getByText('Limit 5')).toBeInTheDocument();
  });
});
