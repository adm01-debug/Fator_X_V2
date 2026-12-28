import { useCallback, useEffect, useMemo } from 'react';
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type NodeDragHandler,
  MarkerType,
} from 'reactflow';
import 'reactflow/dist/style.css';
import type { GraphNode, GraphEdge } from '@/services/agentGraphService';

interface Props {
  nodes: GraphNode[];
  edges: GraphEdge[];
  entryNodeId: string | null;
  activeNodeId?: string | null;
  onChange: (nodes: GraphNode[], edges: GraphEdge[]) => void;
  onSelect: (nodeId: string | null) => void;
}

export function GraphCanvas({
  nodes,
  edges,
  entryNodeId,
  activeNodeId,
  onChange,
  onSelect,
}: Props) {
  const rfNodes = useMemo<Node[]>(
    () =>
      nodes.map((n) => ({
        id: n.id,
        position: n.position ?? { x: 0, y: 0 },
        data: { label: n.label || n.role || 'Nó' },
        type: 'default',
        // Nó só sai pelo botão do painel, que também acerta o nó de entrada.
        deletable: false,
        style: {
          background: n.id === activeNodeId ? 'hsl(var(--primary) / 0.3)' : 'hsl(var(--card))',
          color: 'hsl(var(--foreground))',
          border:
            n.id === entryNodeId ? '2px solid hsl(var(--primary))' : '1px solid hsl(var(--border))',
          borderRadius: 8,
          padding: 10,
          fontSize: 12,
          minWidth: 140,
          boxShadow: n.id === activeNodeId ? '0 0 0 4px hsl(var(--primary) / 0.2)' : undefined,
        },
      })),
    [nodes, entryNodeId, activeNodeId],
  );

  const rfEdges = useMemo<Edge[]>(
    () =>
      edges.map((e, i) => ({
        id: e.id ?? `e-${i}-${e.from}-${e.to}`,
        source: e.from,
        target: e.to,
        label: e.condition,
        animated: true,
        markerEnd: { type: MarkerType.ArrowClosed },
        style: { stroke: 'hsl(var(--primary))', strokeWidth: 1.5 },
      })),
    [edges],
  );

  const [reactNodes, setReactNodes, onNodesChange] = useNodesState(rfNodes);
  const [reactEdges, setReactEdges, onEdgesChange] = useEdgesState(rfEdges);

  useEffect(() => {
    setReactNodes(rfNodes);
  }, [rfNodes, setReactNodes]);
  useEffect(() => {
    setReactEdges(rfEdges);
  }, [rfEdges, setReactEdges]);

  const onConnect = useCallback(
    (c: Connection) => {
      if (!c.source || !c.target) return;
      const newEdges = [...edges, { from: c.source, to: c.target }];
      onChange(nodes, newEdges);
      setReactEdges((eds) => addEdge(c, eds));
    },
    [edges, nodes, onChange, setReactEdges],
  );

  /** Seta apagada pelo teclado: grava o grafo sem ela. */
  const handleEdgesDelete = useCallback(
    (apagadas: Edge[]) => {
      const ids = new Set(apagadas.map((e) => e.id));
      onChange(
        nodes,
        edges.filter((_, i) => !ids.has(rfEdges[i].id)),
      );
    },
    [edges, nodes, onChange, rfEdges],
  );

  /** Grava uma vez as posições que chegaram, preservando o resto do grafo. */
  const persistirPosicoes = useCallback(
    (posicoes: Map<string, { x: number; y: number }>) => {
      if (posicoes.size === 0) return;
      onChange(
        nodes.map((n) => {
          const nova = posicoes.get(n.id);
          return nova ? { ...n, position: nova } : n;
        }) as GraphNode[],
        edges,
      );
    },
    [edges, nodes, onChange],
  );

  /**
   * Arrasto de mouse: grava uma vez só, no release, por `onNodeDragStop`.
   *
   * Antes, todo change de `position` subia para `onChange`, que faz
   * `agentGraphService.updateGraph` — e o React Flow emite um change por
   * `pointermove`. Arrastar um nó virava uma rajada de UPDATE em `agent_graphs`,
   * sem ordem garantida entre as requisições, então a posição gravada podia não
   * ser onde o usuário soltou.
   *
   * Filtrar por `dragging === false` dentro de `onNodesChange` NÃO serve, e isso
   * está medido: em `@reactflow/core/dist/esm/index.js:2822` o release chama
   * `updateNodePositions(dragItems, false, false)` e `:3904-3916` só copia
   * `position`/`positionAbsolute` quando `positionChanged` é true — ou seja, o
   * change de release vem SEM posição nenhuma. Quem filtra por `!!c.position`
   * descarta justamente o release e nunca mais grava.
   *
   * `onNodeDragStop(event, node, nodes)` (`:2820-2830`) entrega os nós já com a
   * posição final de `nodeInternals`, inclusive em arrasto de multisseleção.
   */
  const handleNodeDragStop = useCallback<NodeDragHandler>(
    (_evento, no, nosArrastados) => {
      const posicoes = new Map<string, { x: number; y: number }>();
      for (const n of [no, ...(nosArrastados ?? [])]) {
        if (n?.id) posicoes.set(n.id, n.positionAbsolute ?? n.position);
      }
      persistirPosicoes(posicoes);
    },
    [persistirPosicoes],
  );

  /**
   * Mudança de posição que NÃO vem de arrasto de mouse: seta do teclado
   * (`:2885` chama `updateNodePositions(..., true, false)`, com posição) e
   * change programático. Essas trazem posição e gravam na hora.
   *
   * O movimento na tela durante o arrasto continua a cada frame: `onNodesChange`
   * segue recebendo todos os changes e atualiza o estado local do React Flow.
   */
  const handleNodesChange = useCallback(
    (changes: NodeChange[]) => {
      onNodesChange(changes);
      const posicoes = new Map<string, { x: number; y: number }>();
      for (const c of changes) {
        if (c.type !== 'position' || c.dragging === true) continue;
        const nova = c.positionAbsolute ?? c.position;
        if (nova) posicoes.set(c.id, nova);
      }
      persistirPosicoes(posicoes);
    },
    [onNodesChange, persistirPosicoes],
  );

  return (
    <div className="h-full w-full rounded-lg border bg-muted/20">
      <ReactFlow
        nodes={reactNodes}
        edges={reactEdges}
        onNodesChange={handleNodesChange}
        onNodeDragStop={handleNodeDragStop}
        onEdgesChange={onEdgesChange}
        onEdgesDelete={handleEdgesDelete}
        onConnect={onConnect}
        onNodeClick={(_, n) => onSelect(n.id)}
        onPaneClick={() => onSelect(null)}
        fitView
      >
        <Background color="hsl(var(--muted-foreground) / 0.15)" />
        <Controls />
        <MiniMap nodeColor={() => 'hsl(var(--primary))'} maskColor="hsl(var(--background) / 0.6)" />
      </ReactFlow>
    </div>
  );
}
