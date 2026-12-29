/** "Duplicar como rascunho": o snapshot salvo no versionamento precisa chegar ao Builder. */
import { render, waitFor, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AgentBuilder from '@/pages/AgentBuilder';
import AgentVersioningPage from '@/pages/AgentVersioningPage';
import { TooltipProvider } from '@/components/ui/tooltip';
import { DEFAULT_AGENT } from '@/data/agentBuilderData';
import { listDraftVersions, saveDraftVersion } from '@/services/agentDraftVersionsService';
import { useAgentBuilderStore } from '@/stores/agentBuilderStore';

vi.mock('@/components/agent-builder/AgentBuilderLayout', () => ({
  AgentBuilderLayout: () => null,
}));
vi.mock('@/services/agentsService', () => ({
  getAgentById: async () => ({
    id: 'ag-1',
    name: 'Atual',
    mission: 'missão atual',
    persona: 'assistant',
    model: 'gpt-4o',
    reasoning: 'react',
    config: {},
  }),
  // Snapshot do autosave do Builder: colunas `mission`/`persona` nulas.
  getAgentVersions: async () => [
    {
      id: 'ver-1',
      agent_id: 'ag-1',
      version: 1,
      model: 'gpt-4o',
      persona: null,
      mission: null,
      config: { mission: 'missão da v1', persona: 'analyst', reasoning: 'cot' },
      change_summary: null,
      changes: null,
      created_at: '2026-12-01T00:00:00Z',
    },
  ],
  restoreAgentVersion: vi.fn(),
}));

beforeEach(() => {
  localStorage.clear();
  useAgentBuilderStore.setState({
    loadAgentFromDB: async (id: string) => {
      useAgentBuilderStore.setState({
        agent: { ...DEFAULT_AGENT, id, name: 'Do banco' },
        isDirty: false,
      });
    },
  });
});

describe('AgentBuilder ?draft=', () => {
  it('aplica o rascunho do agente como alteração não salva', async () => {
    const draft = saveDraftVersion({
      agent: { ...DEFAULT_AGENT, id: 'ag-1', name: 'Da v2' },
      label: 'Cópia da v2',
    });

    render(
      <MemoryRouter initialEntries={[`/builder/ag-1?draft=${draft.id}`]}>
        <Routes>
          <Route path="/builder/:id" element={<AgentBuilder />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(useAgentBuilderStore.getState().agent.name).toBe('Da v2'));
    expect(useAgentBuilderStore.getState().isDirty).toBe(true);
  });
});

describe('AgentVersioningPage — duplicar como rascunho', () => {
  it('copia o que a versão guardou em `config`, não os valores atuais', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TooltipProvider>
          <MemoryRouter initialEntries={['/agents/ag-1/versions']}>
            <Routes>
              <Route path="/agents/:id/versions" element={<AgentVersioningPage />} />
            </Routes>
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Duplicar como rascunho/ }));

    expect(listDraftVersions('ag-1')[0].snapshot).toMatchObject({
      name: 'Atual',
      mission: 'missão da v1',
      persona: 'analyst',
      reasoning: 'cot',
    });
  });
});
