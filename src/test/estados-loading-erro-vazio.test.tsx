/**
 * L11-056: carregando, vazio e falha são três estados diferentes. Antes, o fórum
 * público ficava em "Carregando..." para sempre com endereço inexistente e a tela
 * de alertas dizia "Nenhuma regra criada" quando a leitura tinha falhado.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ReactElement } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';

const listarRegras = vi.hoisted(() => vi.fn());

vi.mock('@/services/knowledgeManagementService', () => ({
  getHelpCenterBySlug: vi.fn(async () => null),
  listThreads: vi.fn(),
  getThread: vi.fn(),
  listPosts: vi.fn(),
  createThread: vi.fn(),
  createPost: vi.fn(),
  markAsAnswer: vi.fn(),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('@/services/agentsService', () => ({ getAgentById: vi.fn(async () => null) }));
vi.mock('@/services/agentTracesService', () => ({
  listAgentTraces: vi.fn(async () => ({ traces: [], total: 0 })),
}));
vi.mock('@/services/alertRulesService', () => ({
  alertRulesService: { peek: () => [], list: listarRegras },
  evaluateRule: () => ({ triggers: false }),
  makeRuleFromTemplate: vi.fn(),
  ALERT_RULE_TEMPLATES: [],
}));
vi.mock('@/components/agents/alerts/AlertRuleEditor', () => ({ AlertRuleEditor: () => null }));
vi.mock('@/components/agents/alerts/AlertSimulationPanel', () => ({
  AlertSimulationPanel: () => null,
}));

import PublicForumPage from '@/pages/PublicForumPage';
import AgentAlertsPage from '@/pages/AgentAlertsPage';

function abrir(caminho: string, rota: string, pagina: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[caminho]}>
          <Routes>
            <Route path={rota} element={pagina} />
          </Routes>
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

describe('estados de carregando, falha e vazio', () => {
  it('fórum de central inexistente diz que não encontrou', async () => {
    abrir('/help/nao-existe/forum', '/help/:slug/forum', <PublicForumPage />);
    expect(await screen.findByText('Central de ajuda não encontrada.')).toBeInTheDocument();
  });

  it('alertas: enquanto carrega não anuncia "Nenhuma regra criada"', () => {
    listarRegras.mockReturnValue(new Promise(() => {}));
    abrir('/agents/a1/alerts', '/agents/:id/alerts', <AgentAlertsPage />);
    expect(screen.getByRole('status', { name: 'Carregando regras' })).toBeInTheDocument();
    expect(screen.queryByText('Nenhuma regra criada')).not.toBeInTheDocument();
  });

  it('alertas: falha na leitura mostra erro, não lista vazia', async () => {
    listarRegras.mockRejectedValue(new Error('permission denied'));
    abrir('/agents/a1/alerts', '/agents/:id/alerts', <AgentAlertsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('permission denied');
    expect(screen.queryByText('Nenhuma regra criada')).not.toBeInTheDocument();
  });
});
