import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const listWorkflowRuns = vi.fn();
vi.mock('@/services/workflowsService', () => ({
  listWorkflowRuns: (...a: unknown[]) => listWorkflowRuns(...a),
}));

const getExecutionTimeline = vi.fn();
vi.mock('@/services/workflowCheckpointService', () => ({
  getExecutionTimeline: (...a: unknown[]) => getExecutionTimeline(...a),
  getCheckpoint: vi.fn(),
  forkFromCheckpoint: vi.fn(),
  recoverExecution: vi.fn(),
}));

vi.mock('@/lib/workflows/exportTimeTravelReport', () => ({
  downloadMarkdown: vi.fn(),
  openPrintablePdf: vi.fn(),
}));

import { WorkflowRunsHistory } from '@/components/workflows/WorkflowRunsHistory';

function renderizar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <WorkflowRunsHistory />
    </QueryClientProvider>,
  );
}

describe('WorkflowRunsHistory — timeline de execução', () => {
  beforeEach(() => {
    listWorkflowRuns.mockReset();
    getExecutionTimeline.mockReset();
  });

  it('mostra o botão de timeline em cada execução', async () => {
    listWorkflowRuns.mockResolvedValue([
      { id: 'exec-1', total_steps: 3, current_step: 2, status: 'completed', workflows: { name: 'Fluxo A' } },
    ]);
    renderizar();
    expect(await screen.findByRole('button', { name: /ver timeline/i })).toBeInTheDocument();
  });

  it('abre o painel de time-travel com o id da execução clicada', async () => {
    listWorkflowRuns.mockResolvedValue([
      { id: 'exec-1', total_steps: 3, current_step: 2, status: 'completed', workflows: { name: 'Fluxo A' } },
    ]);
    getExecutionTimeline.mockResolvedValue([]);
    renderizar();
    await userEvent.click(await screen.findByRole('button', { name: /ver timeline/i }));
    await waitFor(() => expect(getExecutionTimeline).toHaveBeenCalledWith('exec-1'));
    expect(screen.getByRole('button', { name: /fechar timeline/i })).toBeInTheDocument();
  });

  it('mostra os passos que o motor gravou no próprio run', async () => {
    listWorkflowRuns.mockResolvedValue([
      {
        id: 'run-1',
        status: 'awaiting_approval',
        output: { state: { _history: ['step_0'], step_0_output: 'rascunho pronto' } },
      },
    ]);
    renderizar();
    await userEvent.click(await screen.findByRole('button', { name: /ver timeline/i }));
    expect(screen.getByText('rascunho pronto')).toBeInTheDocument();
    expect(getExecutionTimeline).not.toHaveBeenCalled();
  });

  it('fecha o painel ao clicar de novo', async () => {
    listWorkflowRuns.mockResolvedValue([
      { id: 'exec-1', total_steps: 3, current_step: 2, status: 'completed', workflows: { name: 'Fluxo A' } },
    ]);
    getExecutionTimeline.mockResolvedValue([]);
    renderizar();
    const botao = await screen.findByRole('button', { name: /ver timeline/i });
    await userEvent.click(botao);
    await screen.findByRole('button', { name: /fechar timeline/i });
    await userEvent.click(screen.getByRole('button', { name: /fechar timeline/i }));
    expect(screen.getByRole('button', { name: /ver timeline/i })).toHaveAttribute('aria-expanded', 'false');
  });
});
