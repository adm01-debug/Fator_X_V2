/** Telas que diziam ter gravado, conferido ou carregado sem que isso tivesse acontecido. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  saveCanvas: vi.fn(),
  createSchedule: vi.fn(),
  notas: { data: undefined as unknown, isSuccess: false, isError: false },
  mcpInsert: vi.fn(),
  getAgent: vi.fn(),
  createDeployment: vi.fn(),
  toastErro: vi.fn(),
  toastOk: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { error: h.toastErro, success: h.toastOk, warning: vi.fn() }),
}));
vi.mock('@/hooks/use-workflow-persistence', () => ({
  useWorkflowPersistence: () => ({
    workflows: [],
    saving: false,
    loadError: null,
    selectedId: null,
    setSelectedId: vi.fn(),
    saveCanvas: h.saveCanvas,
  }),
}));
vi.mock('@/components/workflows/WorkflowTemplatesGallery', () => ({
  WorkflowTemplatesGallery: () => null,
}));
vi.mock('@/components/workflows/WorkflowCanvas', () => ({
  WorkflowCanvas: ({ onSave }: { onSave: () => void }) => (
    <button onClick={onSave}>salvar da barra</button>
  ),
}));
vi.mock('@/services/notesService', () => ({ useNotes: () => h.notas }));
vi.mock('@/hooks/useNotes', () => ({ useNotes: () => h.notas }));
vi.mock('@/lib/inquilino', () => ({
  carimboDoInquilino: async () => ({ workspace_id: 'ws', user_id: 'u' }),
}));
vi.mock('@/lib/agentService', async (original) => ({
  ...(await original<object>()),
  getAgent: h.getAgent,
}));
vi.mock('@/services/deploymentsService', () => ({ createDeployment: h.createDeployment }));

import { DeploymentWizard } from '@/components/deployments/DeploymentWizard';
import { WorkflowCanvasTab } from '@/components/workflows/WorkflowCanvasTab';
import { DEFAULT_AGENT } from '@/data/agentBuilderData';
import { useWorkflowStore } from '@/stores/workflowStore';

const montar = (ui: ReactElement) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {ui}
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  useWorkflowStore.getState().reset();
});

describe('canvas de workflow', () => {
  const no = { id: 'node_1', type: 'agent', position: { x: 1, y: 2 }, data: { label: 'Meu' } };

  it('os dois botões gravam o desenho do usuário, e o id fica disponível para executar', async () => {
    h.saveCanvas.mockResolvedValue('wf-1');
    useWorkflowStore.setState({ nodes: [no], workflowName: 'Fluxo real', isDirty: true });
    montar(<WorkflowCanvasTab />);

    fireEvent.click(screen.getByText('salvar da barra'));
    await waitFor(() => expect(useWorkflowStore.getState().workflowId).toBe('wf-1'));
    expect(h.saveCanvas.mock.calls[0].slice(0, 4)).toEqual(['Fluxo real', [no], [], null]);
    expect(useWorkflowStore.getState().isDirty).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: /Atualizar/ }));
    await waitFor(() => expect(h.saveCanvas).toHaveBeenCalledTimes(2));
    expect(h.saveCanvas.mock.calls[1][3]).toBe('wf-1');
  });

  it('gravação recusada mantém o aviso de não salvo', async () => {
    h.saveCanvas.mockResolvedValue(null);
    useWorkflowStore.setState({ nodes: [no], isDirty: true });
    montar(<WorkflowCanvasTab />);
    fireEvent.click(screen.getByText('salvar da barra'));
    await waitFor(() => expect(h.saveCanvas).toHaveBeenCalled());
    expect(useWorkflowStore.getState()).toMatchObject({ workflowId: null, isDirty: true });
  });

  it('limpar durante a gravação não prende o canvas vazio ao workflow salvo', async () => {
    let concluir: (id: string) => void = () => {};
    h.saveCanvas.mockReturnValue(new Promise<string>((ok) => (concluir = ok)));
    useWorkflowStore.setState({ nodes: [no], isDirty: true });
    montar(<WorkflowCanvasTab />);
    fireEvent.click(screen.getByText('salvar da barra'));
    useWorkflowStore.getState().reset();
    concluir('wf-1');
    await new Promise((r) => setTimeout(r, 0));
    expect(useWorkflowStore.getState().workflowId).toBeNull();
  });
});

describe('assistente de implantação', () => {
  const abrir = async (ambiente: 'Staging' | 'Produção') => {
    montar(
      <DeploymentWizard
        agentId="a1"
        agentName="Agente"
        isOpen
        onOpenChange={() => {}}
        onDeploy={() => {}}
      />,
    );
    fireEvent.click(screen.getByText(ambiente));
    fireEvent.click(screen.getByRole('button', { name: /Próximo Passo/ }));
  };

  it('mostra a prontidão medida e barra produção de agente incompleto', async () => {
    h.getAgent.mockResolvedValue({ ...DEFAULT_AGENT, name: 'Agente', version: 7 });
    await abrir('Produção');
    expect(await screen.findByText(/Produção exige nota/)).toBeInTheDocument();
    expect(screen.queryByText('Passou')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Próximo Passo/ })).toBeDisabled();
  });

  it('em staging segue e mostra a versão do agente', async () => {
    h.getAgent.mockResolvedValue({ ...DEFAULT_AGENT, name: 'Agente', version: 7 });
    await abrir('Staging');
    await screen.findByText(/Prontidão do agente/);
    fireEvent.click(screen.getByRole('button', { name: /Próximo Passo/ }));
    expect(screen.getByText('v7')).toBeInTheDocument();
  });

  it('sem conseguir ler o agente, avisa e não segue', async () => {
    h.getAgent.mockRejectedValue(new Error('sem rede'));
    await abrir('Staging');
    expect(await screen.findByText(/Não foi possível conferir o agente/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Próximo Passo/ })).toBeDisabled();
  });
});
