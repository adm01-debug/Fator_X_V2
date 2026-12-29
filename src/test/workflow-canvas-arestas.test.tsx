import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/**
 * O canvas de workflow não tinha caminho para criar nem remover ligação entre
 * blocos: `addEdge`/`removeEdge` existiam no store e nenhum componente os
 * chamava; os quatro "pontos de conexão" eram `<div cursor-pointer>` sem
 * handler, e a camada SVG das arestas era `pointer-events-none` com um `<path>`
 * sem `onClick`. A aba instruía o usuário a conectar por esses pontos.
 *
 * Estes testes prendem o comportamento no lugar: ligar em dois cliques, recusar
 * laço no próprio bloco, recusar duplicata e remover pela linha.
 */

const toastInfo = vi.fn();
const toastError = vi.fn();
const toastWarning = vi.fn();
const toastSuccess = vi.fn();
vi.mock('sonner', () => ({
  toast: {
    info: (m: string) => toastInfo(m),
    error: (m: string) => toastError(m),
    warning: (m: string) => toastWarning(m),
    success: (m: string) => toastSuccess(m),
  },
}));

const executeWorkflow = vi.fn();
vi.mock('@/services/workflowsService', () => ({
  executeWorkflow: (...args: unknown[]) => executeWorkflow(...args),
}));

const { WorkflowCanvas } = await import('@/components/workflows/WorkflowCanvas');
const { useWorkflowStore } = await import('@/stores/workflowStore');

function montarDoisBlocos() {
  useWorkflowStore.setState({
    workflowId: 'wf-1',
    workflowName: 'Teste',
    isDirty: false,
    nodes: [
      {
        id: 'n1',
        type: 'start',
        position: { x: 0, y: 0 },
        data: { label: 'Início', type: 'start', config: {}, status: 'idle' },
      },
      {
        id: 'n2',
        type: 'agent',
        position: { x: 0, y: 200 },
        data: { label: 'Agente', type: 'agent', config: {}, status: 'idle' },
      },
    ],
    edges: [],
    selectedNodeId: null,
  });
}

describe('canvas de workflow: ligação entre blocos', () => {
  beforeEach(() => {
    toastInfo.mockClear();
    toastError.mockClear();
    toastWarning.mockClear();
    toastSuccess.mockClear();
    executeWorkflow.mockReset();
    montarDoisBlocos();
  });

  it('liga dois blocos em dois cliques: saída da origem, entrada do destino', async () => {
    const user = userEvent.setup();
    render(<WorkflowCanvas />);

    await user.click(screen.getByLabelText('Saída de Início (bloco 1)'));
    await user.click(screen.getByLabelText(/entrada de Agente \(bloco \d\)/i));

    const { edges } = useWorkflowStore.getState();
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({ source: 'n1', target: 'n2' });
    expect(useWorkflowStore.getState().isDirty).toBe(true);
  });

  it('recusa ligação do bloco nele mesmo, sem criar aresta', async () => {
    const user = userEvent.setup();
    useWorkflowStore.setState({
      nodes: [
        {
          id: 'n2',
          type: 'agent',
          position: { x: 0, y: 0 },
          data: { label: 'Agente', type: 'agent', config: {}, status: 'idle' },
        },
      ],
      edges: [],
    });
    render(<WorkflowCanvas />);

    await user.click(screen.getByLabelText('Saída de Agente (bloco 1)'));
    await user.click(screen.getByLabelText(/entrada de Agente \(bloco \d\)/i));

    expect(useWorkflowStore.getState().edges).toHaveLength(0);
    expect(toastError).toHaveBeenCalledWith('Um bloco não pode se ligar a si mesmo.');
  });

  it('não duplica uma ligação que já existe', async () => {
    const user = userEvent.setup();
    useWorkflowStore.setState({ edges: [{ id: 'e1', source: 'n1', target: 'n2' }] });
    render(<WorkflowCanvas />);

    await user.click(screen.getByLabelText('Saída de Início (bloco 1)'));
    await user.click(screen.getByLabelText(/entrada de Agente \(bloco \d\)/i));

    expect(useWorkflowStore.getState().edges).toHaveLength(1);
    expect(toastInfo).toHaveBeenCalledWith('Essa ligação já existe.');
  });

  it('avisa quando o usuário clica na entrada sem ter escolhido a origem', async () => {
    const user = userEvent.setup();
    render(<WorkflowCanvas />);

    await user.click(screen.getByLabelText(/entrada de Agente \(bloco \d\)/i));

    expect(useWorkflowStore.getState().edges).toHaveLength(0);
    expect(toastInfo).toHaveBeenCalledWith(
      'Clique primeiro na saída do bloco de origem (o ponto de baixo).',
    );
  });

  it('recusa fechar a ligação quando o bloco de origem foi apagado', async () => {
    const user = userEvent.setup();
    render(<WorkflowCanvas />);

    await user.click(screen.getByLabelText('Saída de Início (bloco 1)'));
    // Delete no bloco de origem: `pendente` é estado local e não é limpo por isso.
    useWorkflowStore.getState().removeNode('n1');
    await user.click(screen.getByLabelText(/entrada de Agente \(bloco \d\)/i));

    expect(useWorkflowStore.getState().edges).toHaveLength(0);
    expect(toastError).toHaveBeenCalledWith(
      'O bloco de origem não existe mais. Escolha a saída de novo.',
    );
  });

  it('dois blocos do mesmo tipo têm nomes acessíveis distintos', () => {
    useWorkflowStore.setState({
      nodes: [
        {
          id: 'a',
          type: 'agent',
          position: { x: 0, y: 0 },
          data: { label: 'Agente', type: 'agent', config: {}, status: 'idle' },
        },
        {
          id: 'b',
          type: 'agent',
          position: { x: 0, y: 200 },
          data: { label: 'Agente', type: 'agent', config: {}, status: 'idle' },
        },
      ],
      edges: [],
    });
    render(<WorkflowCanvas />);

    expect(screen.getByLabelText('Saída de Agente (bloco 1)')).toBeTruthy();
    expect(screen.getByLabelText('Saída de Agente (bloco 2)')).toBeTruthy();
  });

  it('condição: Sim e Não para o mesmo destino não viram a mesma linha', () => {
    useWorkflowStore.setState({
      nodes: [
        {
          id: 'c',
          type: 'condition',
          position: { x: 0, y: 0 },
          data: { label: 'Decide', type: 'condition', config: {}, status: 'idle' },
        },
        {
          id: 'd',
          type: 'agent',
          position: { x: 0, y: 200 },
          data: { label: 'Agente', type: 'agent', config: {}, status: 'idle' },
        },
      ],
      edges: [
        { id: 'e-sim', source: 'c', target: 'd', sourceHandle: 'sim' },
        { id: 'e-nao', source: 'c', target: 'd', sourceHandle: 'nao' },
      ],
    });
    render(<WorkflowCanvas />);

    const sim = screen.getByLabelText('Remover ligação Sim: Decide → Agente');
    const nao = screen.getByLabelText('Remover ligação Não: Decide → Agente');
    // Rótulos distintos e curvas distintas: antes as duas saíam do centro do nó.
    expect(sim.getAttribute('d')).not.toEqual(nao.getAttribute('d'));
  });

  // Limite honesto deste caso: jsdom não aplica `pointer-events`, então o clique
  // acerta o alvo mesmo que o CSS o bloqueasse no browser. O que ele prova é que
  // existe alvo com nome acessível e que o handler remove a aresta — não que o
  // alvo seja clicável com o mouse. Isso só um teste de browser (e2e) prova.
  it('remove a ligação ao clicar na linha', async () => {
    const user = userEvent.setup();
    useWorkflowStore.setState({ edges: [{ id: 'e1', source: 'n1', target: 'n2' }] });
    render(<WorkflowCanvas />);

    await user.click(screen.getByLabelText('Remover ligação Início → Agente'));

    expect(useWorkflowStore.getState().edges).toHaveLength(0);
  });
});

/**
 * `executeWorkflow` caía num `catch` vazio quando `workflow-engine-v2` falhava e
 * executava um LLM por nó, devolvendo `stepsExecuted` como se o motor tivesse
 * rodado — a tela mostrava `toast.success`. O dono não distinguia "rodou" de
 * "caiu e um LLM fingiu", pagando LLM a cada tentativa.
 */
describe('canvas de workflow: execução em modo degradado', () => {
  beforeEach(() => {
    toastWarning.mockClear();
    toastSuccess.mockClear();
    executeWorkflow.mockReset();
    montarDoisBlocos();
  });

  it('avisa que o motor caiu em vez de anunciar sucesso', async () => {
    const user = userEvent.setup();
    executeWorkflow.mockResolvedValue({
      stepsExecuted: 2,
      cost: 0.0123,
      viaFallback: true,
      motivoFallback: 'workflow-engine status failed',
    });
    render(<WorkflowCanvas />);

    await user.click(screen.getByRole('button', { name: /executar/i }));

    expect(toastSuccess).not.toHaveBeenCalled();
    expect(toastWarning).toHaveBeenCalledTimes(1);
    const aviso = toastWarning.mock.calls[0][0] as string;
    expect(aviso).toMatch(/indisponível/i);
    expect(aviso).toContain('2 etapas');
    expect(aviso).toContain('US$ 0.0123');
  });

  it('anuncia sucesso só quando o motor de verdade rodou', async () => {
    const user = userEvent.setup();
    executeWorkflow.mockResolvedValue({ stepsExecuted: 2, cost: 0, viaFallback: false });
    render(<WorkflowCanvas />);

    await user.click(screen.getByRole('button', { name: /executar/i }));

    expect(toastWarning).not.toHaveBeenCalled();
    expect(toastSuccess).toHaveBeenCalledWith('Workflow executado: 2 steps concluídos');
  });
});
