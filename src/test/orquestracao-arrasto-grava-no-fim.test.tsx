import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useState } from 'react';
import { render } from '@testing-library/react';

/**
 * Arrastar um nó no canvas de orquestração gravava no banco a cada frame: todo
 * change de `position` do React Flow ia para `onChange`, que chama
 * `agentGraphService.updateGraph`. Uma rajada de UPDATE por arrasto, sem ordem
 * garantida — a posição gravada podia não ser onde o usuário soltou.
 *
 * O que se tranca aqui: durante o arrasto (`dragging: true`) nada é persistido,
 * e no release (`dragging: false`) grava uma vez, com a posição final.
 */

// Captura o `onNodesChange` que o GraphCanvas entrega ao React Flow.
let capturado: ((changes: unknown[]) => void) | null = null;

vi.mock('reactflow/dist/style.css', () => ({}));
vi.mock('reactflow', () => {
  return {
    __esModule: true,
    default: ({ onNodesChange }: { onNodesChange: (c: unknown[]) => void }) => {
      capturado = onNodesChange;
      return null;
    },
    Background: () => null,
    Controls: () => null,
    MiniMap: () => null,
    addEdge: (c: unknown, eds: unknown[]) => [...eds, c],
    useNodesState: (initial: unknown[]) => {
      const [n, setN] = useState(initial);
      return [n, setN, vi.fn()];
    },
    useEdgesState: (initial: unknown[]) => {
      const [e, setE] = useState(initial);
      return [e, setE, vi.fn()];
    },
    MarkerType: { ArrowClosed: 'arrowclosed' },
  };
});

const { GraphCanvas } = await import('@/components/orchestration/GraphCanvas');

const NOS = [
  { id: 'n1', label: 'A', role: '', agent_id: null, position: { x: 0, y: 0 } },
  { id: 'n2', label: 'B', role: '', agent_id: null, position: { x: 50, y: 50 } },
];

describe('canvas de orquestração: arrasto só grava no fim', () => {
  const onChange = vi.fn();

  beforeEach(() => {
    onChange.mockClear();
    capturado = null;
    render(
      <GraphCanvas
        nodes={NOS}
        edges={[]}
        entryNodeId="n1"
        onChange={onChange}
        onSelect={vi.fn()}
      />,
    );
  });

  it('não grava nada enquanto o nó está sendo arrastado', () => {
    for (let i = 1; i <= 20; i++) {
      capturado?.([{ type: 'position', id: 'n1', position: { x: i, y: i }, dragging: true }]);
    }
    expect(onChange).not.toHaveBeenCalled();
  });

  it('grava uma vez no release, com a posição final', () => {
    for (let i = 1; i <= 20; i++) {
      capturado?.([{ type: 'position', id: 'n1', position: { x: i, y: i }, dragging: true }]);
    }
    capturado?.([{ type: 'position', id: 'n1', position: { x: 20, y: 20 }, dragging: false }]);

    expect(onChange).toHaveBeenCalledTimes(1);
    const [nosGravados] = onChange.mock.calls[0];
    expect(nosGravados.find((n: { id: string }) => n.id === 'n1').position).toEqual({ x: 20, y: 20 });
    // O nó que não se moveu continua onde estava.
    expect(nosGravados.find((n: { id: string }) => n.id === 'n2').position).toEqual({ x: 50, y: 50 });
  });

  it('prefere positionAbsolute quando o React Flow manda os dois', () => {
    capturado?.([
      {
        type: 'position',
        id: 'n1',
        position: { x: 10, y: 10 },
        positionAbsolute: { x: 11, y: 12 },
        dragging: false,
      },
    ]);
    const [nosGravados] = onChange.mock.calls[0];
    expect(nosGravados.find((n: { id: string }) => n.id === 'n1').position).toEqual({ x: 11, y: 12 });
  });

  it('grava change programático de posição, que vem sem dragging', () => {
    capturado?.([{ type: 'position', id: 'n2', position: { x: 7, y: 8 } }]);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('ignora change que não é de posição', () => {
    capturado?.([{ type: 'select', id: 'n1', selected: true }]);
    capturado?.([{ type: 'dimensions', id: 'n1', dimensions: { width: 10, height: 10 } }]);
    expect(onChange).not.toHaveBeenCalled();
  });
});
