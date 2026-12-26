import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const store = {
  selectedNodeId: null as string | null,
  selectNode: vi.fn(),
};
vi.mock('@/stores/workflowStore', () => ({ useWorkflowStore: () => store }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { WorkflowCanvas, type CanvasNode } from '@/components/workflows/WorkflowCanvas';

const no = (id: string): CanvasNode => ({
  id,
  type: 'llm_call',
  position: { x: 0, y: 0 },
  data: { label: id, type: 'llm_call' },
});

describe('WorkflowCanvas — persistencia do desenho', () => {
  beforeEach(() => {
    store.selectNode.mockClear();
  });

  it('desenha o workflow recebido por prop, e nao um store paralelo', () => {
    // O defeito original: o canvas lia de uma store que ninguem carregava, entao
    // carregar um workflow salvo mostrava o quadro vazio.
    render(
      <WorkflowCanvas
        nodes={[no('alpha'), no('beta')]}
        edges={[]}
        onNodesChange={vi.fn()}
        onEdgesChange={vi.fn()}
        onSave={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    expect(screen.getByText('alpha')).toBeInTheDocument();
    expect(screen.getByText('beta')).toBeInTheDocument();
  });

  it('liga dois nos e entrega a aresta source/target para o motor', () => {
    const onEdgesChange = vi.fn();
    render(
      <WorkflowCanvas
        nodes={[no('alpha'), no('beta')]}
        edges={[]}
        onNodesChange={vi.fn()}
        onEdgesChange={onEdgesChange}
        onSave={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByLabelText('Conectar a partir de alpha'));
    fireEvent.click(screen.getByText('beta'));
    expect(onEdgesChange).toHaveBeenCalledTimes(1);
    const [arestas] = onEdgesChange.mock.calls[0];
    expect(arestas).toHaveLength(1);
    expect(arestas[0]).toMatchObject({ source: 'alpha', target: 'beta' });
  });

  it('nao cria aresta duplicada nem laco no mesmo no', () => {
    const onEdgesChange = vi.fn();
    render(
      <WorkflowCanvas
        nodes={[no('alpha'), no('beta')]}
        edges={[{ id: 'e1', source: 'alpha', target: 'beta' }]}
        onNodesChange={vi.fn()}
        onEdgesChange={onEdgesChange}
        onSave={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByLabelText('Conectar a partir de alpha'));
    fireEvent.click(screen.getByText('beta'));
    fireEvent.click(screen.getByLabelText('Conectar a partir de alpha'));
    fireEvent.click(screen.getByText('alpha'));
    expect(onEdgesChange).not.toHaveBeenCalled();
  });

  it('dispara o save do tab, que e quem persiste', () => {
    const onSave = vi.fn();
    render(
      <WorkflowCanvas
        nodes={[no('alpha')]}
        edges={[]}
        isDirty
        onNodesChange={vi.fn()}
        onEdgesChange={vi.fn()}
        onSave={onSave}
        onClear={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText(/Salvar/));
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});
