import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useState } from 'react';
import { render } from '@testing-library/react';

/**
 * Arrastar um nó no canvas de orquestração gravava no banco a cada frame: todo
 * change de `position` do React Flow ia para `onChange`, que chama
 * `agentGraphService.updateGraph`. Uma rajada de UPDATE por arrasto, sem ordem
 * garantida — a posição gravada podia não ser onde o usuário soltou.
 *
 * A primeira tentativa de correção filtrava `dragging !== true` dentro de
 * `onNodesChange` e QUEBROU o recurso: medido em
 * `@reactflow/core/dist/esm/index.js:2822`, o release chama
 * `updateNodePositions(dragItems, false, false)`, e `:3904-3916` só copia
 * `position`/`positionAbsolute` quando `positionChanged` é true — o change de
 * release vem SEM posição. Filtrar por `!!c.position` descartava justamente ele,
 * e arrastar com o mouse nunca mais gravava.
 *
 * Por isso os payloads abaixo são os que a biblioteca emite de verdade, não
 * payloads convenientes: frames com posição e `dragging: true`, release sem
 * posição, e a chamada de `onNodeDragStop` logo depois.
 */

// Captura os dois callbacks que o GraphCanvas entrega ao React Flow.
let aoMudarNos: ((changes: unknown[]) => void) | null = null;
let aoSoltarNo: ((e: unknown, no: unknown, nos: unknown[]) => void) | null = null;

vi.mock('reactflow/dist/style.css', () => ({}));
vi.mock('reactflow', () => {
  return {
    __esModule: true,
    default: ({
      onNodesChange,
      onNodeDragStop,
    }: {
      onNodesChange: (c: unknown[]) => void;
      onNodeDragStop: (e: unknown, n: unknown, ns: unknown[]) => void;
    }) => {
      aoMudarNos = onNodesChange;
      aoSoltarNo = onNodeDragStop;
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

/** Um frame de arrasto, no formato de `updateNodePositions(items, true, true)`. */
function frameDeArrasto(id: string, x: number, y: number) {
  return { id, type: 'position', dragging: true, position: { x, y }, positionAbsolute: { x, y } };
}

/** O release real: `updateNodePositions(items, false, false)` — SEM posição. */
function releaseReal(id: string) {
  return { id, type: 'position', dragging: false };
}

function posicaoGravada(chamada: unknown[], id: string) {
  const [nos] = chamada as [Array<{ id: string; position: { x: number; y: number } }>];
  return nos.find((n) => n.id === id)?.position;
}

describe('canvas de orquestração: arrasto só grava no fim', () => {
  const onChange = vi.fn();

  beforeEach(() => {
    onChange.mockClear();
    aoMudarNos = null;
    aoSoltarNo = null;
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
    for (let i = 1; i <= 20; i++) aoMudarNos?.([frameDeArrasto('n1', i, i)]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('grava uma vez no release, com a posição final — mesmo o release vindo sem posição', () => {
    for (let i = 1; i <= 20; i++) aoMudarNos?.([frameDeArrasto('n1', i, i)]);
    // Exatamente o que o React Flow emite ao soltar: dragging:false e nada mais.
    aoMudarNos?.([releaseReal('n1')]);
    expect(onChange).not.toHaveBeenCalled();

    // E logo em seguida o onNodeDragStop, com o nó já na posição final.
    aoSoltarNo?.(
      {},
      { id: 'n1', position: { x: 20, y: 20 }, positionAbsolute: { x: 20, y: 20 } },
      [],
    );

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(posicaoGravada(onChange.mock.calls[0], 'n1')).toEqual({ x: 20, y: 20 });
    // O nó que não se moveu continua onde estava.
    expect(posicaoGravada(onChange.mock.calls[0], 'n2')).toEqual({ x: 50, y: 50 });
  });

  it('arrasto de multisseleção grava os dois nós numa gravação só', () => {
    aoSoltarNo?.({}, { id: 'n1', position: { x: 10, y: 10 } }, [
      { id: 'n1', position: { x: 10, y: 10 } },
      { id: 'n2', position: { x: 70, y: 80 } },
    ]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(posicaoGravada(onChange.mock.calls[0], 'n1')).toEqual({ x: 10, y: 10 });
    expect(posicaoGravada(onChange.mock.calls[0], 'n2')).toEqual({ x: 70, y: 80 });
  });

  it('prefere positionAbsolute quando o React Flow manda os dois', () => {
    aoSoltarNo?.(
      {},
      { id: 'n1', position: { x: 10, y: 10 }, positionAbsolute: { x: 11, y: 12 } },
      [],
    );
    expect(posicaoGravada(onChange.mock.calls[0], 'n1')).toEqual({ x: 11, y: 12 });
  });

  it('seta do teclado grava na hora (vem com posição e dragging:false)', () => {
    // `updateNodePositions(nodeUpdates, true, false)` em @reactflow/core:2885.
    aoMudarNos?.([
      {
        id: 'n2',
        type: 'position',
        dragging: false,
        position: { x: 7, y: 8 },
        positionAbsolute: { x: 7, y: 8 },
      },
    ]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(posicaoGravada(onChange.mock.calls[0], 'n2')).toEqual({ x: 7, y: 8 });
  });

  it('change programático de posição, sem dragging, grava', () => {
    aoMudarNos?.([{ id: 'n2', type: 'position', position: { x: 3, y: 4 } }]);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('ignora change que não é de posição', () => {
    aoMudarNos?.([{ type: 'select', id: 'n1', selected: true }]);
    aoMudarNos?.([{ type: 'dimensions', id: 'n1', dimensions: { width: 10, height: 10 } }]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('lote misto: o nó ainda em arrasto não tem posição intermediária gravada', () => {
    aoMudarNos?.([
      frameDeArrasto('n1', 99, 99),
      { id: 'n2', type: 'position', dragging: false, position: { x: 5, y: 6 } },
    ]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(posicaoGravada(onChange.mock.calls[0], 'n1')).toEqual({ x: 0, y: 0 });
    expect(posicaoGravada(onChange.mock.calls[0], 'n2')).toEqual({ x: 5, y: 6 });
  });
});
