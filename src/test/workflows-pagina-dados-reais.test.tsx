import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const { listWorkflows, stats } = vi.hoisted(() => ({ listWorkflows: vi.fn(), stats: vi.fn() }));

vi.mock('@/services/workflowsService', () => ({
  listWorkflows,
  saveWorkflow: vi.fn(),
  deleteWorkflow: vi.fn(),
  toggleWorkflowStatus: vi.fn(),
  executeWorkflowStream: vi.fn(),
}));
vi.mock('@/services/workflowRunStatsService', () => ({ getWorkflowRunStats24h: stats }));
vi.mock('@/components/rbac/AccessControl', () => ({ AccessControl: () => null }));
vi.mock('@/components/workflows/WorkflowCanvasTab', () => ({ WorkflowCanvasTab: () => null }));
vi.mock('@/components/workflows/WorkflowRunsHistory', () => ({ WorkflowRunsHistory: () => null }));
vi.mock('@/components/workflows/WorkflowSchedulerTab', () => ({
  WorkflowSchedulerTab: () => null,
}));
vi.mock('@/components/workflows/WorkflowHandoffVisualizer', () => ({
  WorkflowHandoffVisualizer: () => null,
}));
vi.mock('@/components/workflows/WorkflowStepRunsPanel', () => ({
  WorkflowStepRunsPanel: () => null,
}));

import WorkflowsPage from '@/pages/WorkflowsPage';

function abrirLista() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WorkflowsPage />
    </QueryClientProvider>,
  );
  fireEvent.mouseDown(screen.getByRole('tab', { name: /Lista Global/ }), { button: 0 });
}

describe('WorkflowsPage — só dados do banco', () => {
  beforeEach(() => {
    stats.mockResolvedValue({ total: 0, successRate: null });
  });

  it('lista vazia não vira workflows de exemplo nem KPIs fixos', async () => {
    listWorkflows.mockResolvedValue({ data: [], total: 0 });
    abrirLista();

    expect(await screen.findByText(/Nenhum workflow salvo/)).toBeInTheDocument();
    expect(screen.queryByText('Atendimento ao Cliente')).not.toBeInTheDocument();
    expect(screen.queryByText('124')).not.toBeInTheDocument();
    expect(screen.queryByText('99.4%')).not.toBeInTheDocument();
  });

  it('erro na consulta aparece como erro', async () => {
    listWorkflows.mockRejectedValue(new Error('rls negou'));
    abrirLista();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Atendimento ao Cliente')).not.toBeInTheDocument();
  });
});
