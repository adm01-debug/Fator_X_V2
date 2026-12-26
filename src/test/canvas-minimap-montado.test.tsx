import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';

const store = {
  nodes: [] as Array<{
    id: string;
    type?: string;
    position: { x: number; y: number };
    data: { label: string; type?: string };
  }>,
  edges: [] as Array<{ source: string; target: string }>,
  workflowName: 'Fluxo',
  isDirty: false,
  isExecuting: false,
  addNode: vi.fn(),
  setExecuting: vi.fn(),
  clear: vi.fn(),
  setDirty: vi.fn(),
  markClean: vi.fn(),
};

vi.mock('@/stores/workflowStore', () => ({
  useWorkflowStore: () => store,
}));
vi.mock('@/services/workflowsService', () => ({
  executeWorkflow: vi.fn(),
  saveWorkflow: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { WorkflowCanvas } from '@/components/workflows/WorkflowCanvas';

const vazio = {
  nodes: [],
  edges: [],
  onNodesChange: vi.fn(),
  onEdgesChange: vi.fn(),
  onSave: vi.fn(),
  onClear: vi.fn(),
};

describe('WorkflowCanvas — minimapa', () => {
  beforeEach(() => {
    store.nodes = [];
    store.edges = [];
  });

  it('não renderiza o minimapa com o canvas vazio', () => {
    render(<WorkflowCanvas {...vazio} />);
    expect(screen.queryByRole('img', { name: /minimapa/i })).not.toBeInTheDocument();
  });

  it('renderiza o minimapa quando existe pelo menos um nó', async () => {
    const nodes = [
      { id: 'n1', type: 'start', position: { x: 10, y: 10 }, data: { label: 'Início', type: 'start' } },
    ];
    await act(async () => {
      render(<WorkflowCanvas {...vazio} nodes={nodes} />);
    });
    expect(screen.getByRole('img', { name: /minimapa/i })).toBeInTheDocument();
  });
});
