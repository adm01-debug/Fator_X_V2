/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — Workflow Canvas (React Flow)
 * ═══════════════════════════════════════════════════════════════
 * Visual drag-and-drop workflow builder.
 * Uses semantic design tokens instead of hardcoded colors.
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { useWorkflowStore } from '@/stores/workflowStore';
import {
  NODE_TYPES,
  NODE_CATEGORIES,
  NODE_DEFAULTS,
  type NodeType,
  type WorkflowNodeData,
} from './nodes';
import { toast } from 'sonner';
import { handleKeyboardClick } from "@/lib/a11y";
import { CanvasMinimap } from './CanvasMinimap';

// ═══ Custom Node Component ═══
export function WorkflowNode({ data, selected }: { data: WorkflowNodeData; selected: boolean }) {
  const nodeInfo = NODE_TYPES[data.type];
  const statusStyles = {
    idle: 'border-border',
    running: 'border-primary animate-pulse',
    success: 'border-nexus-emerald',
    error: 'border-destructive',
  };

  return (
    <div
      className={`
        bg-card rounded-xl border-2 px-4 py-3 min-w-[200px] max-w-[280px]
        transition-all duration-200 shadow-nexus-lg
        ${selected ? 'border-primary shadow-[0_0_20px_hsl(var(--primary)/0.3)]' : statusStyles[data.status || 'idle']}
      `}
    >
      <div className="flex items-center gap-2 mb-1">
        <span className="text-title-sm">{nodeInfo.icon}</span>
        <span className="text-body-sm font-semibold text-foreground truncate">
          {data.label || nodeInfo.label}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <span
          className="text-meta px-2 py-0.5 rounded-full font-medium"
          style={{ backgroundColor: `${nodeInfo.color}22`, color: nodeInfo.color }}
        >
          {nodeInfo.label}
        </span>
        {data.status === 'running' && (
          <span className="text-meta text-primary animate-pulse">Executando...</span>
        )}
        {data.status === 'success' && (
          <span className="text-meta text-nexus-emerald">✓ Concluído</span>
        )}
        {data.status === 'error' && <span className="text-meta text-destructive">✗ Erro</span>}
      </div>

      {data.type !== 'start' && (
        <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-4 h-4 bg-card border-2 border-primary rounded-full cursor-pointer hover:bg-primary transition-colors" />
      )}

      {data.type === 'condition' ? (
        <>
          <div
            className="absolute -bottom-2 left-1/3 -translate-x-1/2 w-4 h-4 bg-card border-2 border-nexus-emerald rounded-full cursor-pointer hover:bg-nexus-emerald transition-colors"
            title="Sim"
          />
          <div
            className="absolute -bottom-2 left-2/3 -translate-x-1/2 w-4 h-4 bg-card border-2 border-destructive rounded-full cursor-pointer hover:bg-destructive transition-colors"
            title="Não"
          />
        </>
      ) : data.type !== 'output' ? (
        <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-4 h-4 bg-card border-2 border-nexus-emerald rounded-full cursor-pointer hover:bg-nexus-emerald transition-colors" />
      ) : null}
    </div>
  );
}

// ═══ Node Palette (Sidebar) ═══
export function NodePalette({ onAddNode }: { onAddNode: (type: NodeType) => void }) {
  return (
    <div className="w-64 bg-background border-r border-border p-4 overflow-y-auto">
      <h3 className="text-body-sm font-bold text-foreground mb-4">Blocos Disponíveis</h3>
      {NODE_CATEGORIES.map((cat) => (
        <div key={cat.id} className="mb-4">
          <h4 className="text-meta text-muted-foreground uppercase tracking-wider mb-2">
            {cat.label}
          </h4>
          <div className="space-y-1">
            {cat.nodes.map((nodeType) => {
              const info = NODE_TYPES[nodeType as NodeType];
              return (
                <button
                  key={nodeType}
                  onClick={() => onAddNode(nodeType as NodeType)}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-card hover:bg-secondary border border-transparent hover:border-border transition-all text-left group"
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('nodeType', nodeType)}
                >
                  <span className="text-title-sm">{info.icon}</span>
                  <span className="text-meta text-muted-foreground group-hover:text-foreground">
                    {info.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

// ═══ Toolbar ═══
export function WorkflowToolbar({
  name,
  isDirty,
  isExecuting,
  isSaving,
  onSave,
  onExecute,
  onClear,
}: {
  name: string;
  isDirty: boolean;
  isExecuting: boolean;
  isSaving: boolean;
  onSave: () => void;
  onExecute: () => void;
  onClear: () => void;
}) {
  return (
    <div className="h-14 bg-background border-b border-border flex items-center justify-between px-4">
      <div className="flex items-center gap-3">
        <span className="text-title-sm">🔀</span>
        <h2 className="text-title-sm font-bold text-foreground">{name}</h2>
        {isDirty && <span className="text-meta text-nexus-amber">● Não salvo</span>}
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={onClear}
          className="px-3 py-1.5 text-meta text-muted-foreground hover:text-foreground border border-border rounded-lg hover:bg-secondary transition-colors"
        >
          Limpar
        </button>
        <button
          onClick={onSave}
          disabled={!isDirty || isSaving}
          className="px-3 py-1.5 text-meta text-foreground bg-secondary rounded-lg hover:bg-secondary/80 disabled:opacity-50 transition-colors"
        >
          {isSaving ? '⏳ Salvando...' : '💾 Salvar'}
        </button>
        <button
          onClick={onExecute}
          disabled={isExecuting}
          className="px-4 py-1.5 text-meta text-primary-foreground nexus-gradient-bg rounded-lg hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          {isExecuting ? '⏳ Executando...' : '▶️ Executar'}
        </button>
      </div>
    </div>
  );
}

// ═══ Main Canvas ═══
// O componente e CONTROLADO: o `WorkflowCanvasTab` e o dono do desenho salvo
// (`workflows.config` + `workflow_steps`). Antes ele lia tudo de um store
// proprio que ninguem carregava nem salvava — abrir a aba Canvas mostrava um
// quadro vazio, o "Salvar" do toolbar gravava nada e nao existia como ligar um
// no ao outro. A store fica so com o que e transitorio: no selecionado e
// status de execucao.
export interface WorkflowCanvasProps {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  name?: string;
  isDirty?: boolean;
  isSaving?: boolean;
  isExecuting?: boolean;
  runningNodeId?: string | null;
  workflowId?: string | null;
  onNodesChange: (nodes: CanvasNode[]) => void;
  onEdgesChange: (edges: CanvasEdge[]) => void;
  onSave: () => void;
  onClear: () => void;
  onExecute?: () => void;
}

export function WorkflowCanvas({
  nodes,
  edges,
  name = 'Meu Pipeline',
  isDirty = false,
  isSaving = false,
  isExecuting = false,
  runningNodeId = null,
  workflowId = null,
  onNodesChange,
  onEdgesChange,
  onSave,
  onClear,
  onExecute,
}: WorkflowCanvasProps) {
  const store = useWorkflowStore();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  // No de origem da ligacao em curso (clique no ponto de saida -> clique no destino).
  const [connectingFrom, setConnectingFrom] = useState<string | null>(null);
  // Arraste de nos; guardado em ref para o handler de `pointermove` nao remontar.
  const dragRef = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const [viewport, setViewport] = useState({
    scroll: { x: 0, y: 0 },
    containerWidth: 0,
    containerHeight: 0,
  });

  const nodesComStatus: CanvasNode[] = nodes.map((n) => {
    const status = runningNodeId === n.id && isExecuting ? 'running' : (n.data?.status ?? 'idle');
    return status === n.data?.status ? n : { ...n, data: { ...n.data, status } };
  });

  const medirViewport = useCallback(() => {
    const el = canvasRef.current;
    if (!el) return;
    setViewport({
      scroll: { x: el.scrollLeft, y: el.scrollTop },
      containerWidth: el.clientWidth,
      containerHeight: el.clientHeight,
    });
  }, []);

  useEffect(() => {
    medirViewport();
    const el = canvasRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(medirViewport);
    observer.observe(el);
    return () => observer.disconnect();
  }, [medirViewport]);

  // Liga dois nos. Recusa laco em si mesmo e aresta duplicada, que fariam o motor
  // executar o mesmo no duas vezes pelo mesmo caminho.
  const ligar = useCallback(
    (source: string, target: string) => {
      if (!source || !target || source === target) return;
      if (edges.some((e) => e.source === source && e.target === target)) return;
      onEdgesChange([
        ...edges,
        { id: `edge_${crypto.randomUUID().slice(0, 8)}`, source, target },
      ]);
    },
    [edges, onEdgesChange],
  );

  useEffect(() => {
    const mover = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      onNodesChange(
        nodes.map((n) =>
          n.id === d.id
            ? { ...n, position: { x: ev.clientX - d.dx, y: ev.clientY - d.dy } }
            : n,
        ),
      );
    };
    const soltar = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    return () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
    };
  }, [nodes, onNodesChange]);

  const addNode = useCallback(
    (type: NodeType) => {
      const nodeInfo = NODE_TYPES[type];
      const posicao = {
        x: 60 + (nodes.length % 4) * 260,
        y: 80 + Math.floor(nodes.length / 4) * 180,
      };
      onNodesChange([
        ...nodes,
        {
          id: `node_${crypto.randomUUID().slice(0, 8)}`,
          type,
          position: posicao,
          data: {
            label: nodeInfo.label,
            type,
            config: { ...NODE_DEFAULTS[type] },
            status: 'idle',
          },
        },
      ]);
    },
    [nodes, onNodesChange],
  );

  // Persistencia, execucao e limpeza vivem no tab, que e quem conhece o id do
  // workflow salvo. Aqui so repassamos.
  const handleSave = useCallback(() => {
    onSave();
  }, [onSave]);

  const handleExecute = useCallback(() => {
    if (nodes.length === 0) {
      toast.error('Adicione pelo menos um no antes de executar');
      return;
    }
    if (!workflowId) {
      toast.error('Salve o workflow antes de executar');
      return;
    }
    onExecute?.();
  }, [nodes.length, workflowId, onExecute]);

  const handleClear = useCallback(() => {
    store.selectNode(null);
    setConnectingFrom(null);
    onClear();
  }, [store, onClear]);

  return (
    <div className="flex flex-col h-full bg-background">
      <WorkflowToolbar
        name={name}
        isDirty={isDirty}
        isExecuting={isExecuting}
        isSaving={isSaving}
        onSave={handleSave}
        onExecute={handleExecute}
        onClear={handleClear}
      />

      <div className="flex flex-1 overflow-hidden">
        <NodePalette onAddNode={addNode} />

        <div role="button" tabIndex={0} onKeyDown={handleKeyboardClick}
          ref={canvasRef}
          className="flex-1 relative overflow-auto bg-background"
          style={{
            backgroundImage: `radial-gradient(circle, hsl(var(--border)) 1px, transparent 1px)`,
            backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
          }}
          onScroll={medirViewport}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            const type = e.dataTransfer.getData('nodeType') as NodeType;
            if (type && NODE_TYPES[type]) {
              const rect = canvasRef.current?.getBoundingClientRect();
              const x = (e.clientX - (rect?.left || 0)) / zoom;
              const y = (e.clientY - (rect?.top || 0)) / zoom;
              const nodeInfo = NODE_TYPES[type];
              onNodesChange([
                ...nodes,
                {
                  id: `node_${crypto.randomUUID().slice(0, 8)}`,
                  type,
                  position: { x, y },
                  data: {
                    label: nodeInfo.label,
                    type,
                    config: { ...NODE_DEFAULTS[type] },
                    status: 'idle',
                  },
                },
              ]);
            }
          }}
        >
          {/* SVG layer for edge connections */}
          <svg
            className="absolute inset-0 pointer-events-none"
            style={{ width: '100%', height: '100%', overflow: 'visible' }}
          >
            {edges.map((edge) => {
              const sourceNode = nodes.find((n) => n.id === edge.source);
              const targetNode = nodes.find((n) => n.id === edge.target);
              if (!sourceNode || !targetNode) return null;

              const sx = (sourceNode.position.x + 100) * zoom; // center of node (approx 200px wide / 2)
              const sy = (sourceNode.position.y + 40) * zoom; // bottom of node
              const tx = (targetNode.position.x + 100) * zoom;
              const ty = targetNode.position.y * zoom; // top of node
              const cy1 = sy + 40 * zoom;
              const cy2 = ty - 40 * zoom;

              return (
                <g key={edge.id}>
                  <path
                    d={`M ${sx} ${sy} C ${sx} ${cy1}, ${tx} ${cy2}, ${tx} ${ty}`}
                    fill="none"
                    stroke="hsl(var(--primary) / 0.4)"
                    strokeWidth={2}
                    strokeDasharray={isExecuting ? '6 3' : 'none'}
                    className="pointer-events-auto cursor-pointer"
                    style={{ pointerEvents: 'stroke' }}
                    onClick={() => onEdgesChange(edges.filter((e) => e.id !== edge.id))}
                  >
                    <title>Clique para remover a conexão</title>
                  </path>
                  {/* Arrow head */}
                  <polygon
                    points={`${tx - 4},${ty - 8} ${tx + 4},${ty - 8} ${tx},${ty}`}
                    fill="hsl(var(--primary) / 0.5)"
                  />
                </g>
              );
            })}
          </svg>

          {nodesComStatus.map((node) => (
            <div
              key={node.id}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Delete') {
                  onNodesChange(nodes.filter((n) => n.id !== node.id));
                  onEdgesChange(edges.filter((e) => e.source !== node.id && e.target !== node.id));
                }
              }}
              className="absolute cursor-move"
              style={{
                left: node.position.x * zoom,
                top: node.position.y * zoom,
                transform: `scale(${zoom})`,
                transformOrigin: 'top left',
              }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                dragRef.current = {
                  id: node.id,
                  dx: e.clientX - node.position.x * zoom,
                  dy: e.clientY - node.position.y * zoom,
                };
              }}
              onClick={() => {
                // Clique de ligacao: com origem escolhida, o proximo clique no no liga.
                if (connectingFrom && connectingFrom !== node.id) {
                  ligar(connectingFrom, node.id);
                  setConnectingFrom(null);
                  return;
                }
                store.selectNode(node.id);
              }}
            >
              <WorkflowNode
                data={node.data as unknown as WorkflowNodeData}
                selected={store.selectedNodeId === node.id}
              />
              <button
                type="button"
                aria-label={`Conectar a partir de ${node.data?.label ?? node.id}`}
                title={connectingFrom === node.id ? 'Clique no nó de destino' : 'Conectar a outro nó'}
                onClick={(e) => {
                  e.stopPropagation();
                  setConnectingFrom((atual) => (atual === node.id ? null : node.id));
                }}
                className={`absolute -right-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 transition-transform hover:scale-125 ${
                  connectingFrom === node.id
                    ? 'bg-nexus-amber border-nexus-amber'
                    : 'bg-card border-primary'
                }`}
              />
            </div>
          ))}

          {nodes.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center max-w-sm">
                <div className="relative mx-auto mb-6 h-24 w-24 rounded-2xl bg-gradient-to-br from-primary/10 to-accent/10 border border-dashed border-primary/30 flex items-center justify-center">
                  <span className="text-5xl" aria-hidden="true">
                    🔀
                  </span>
                  <div className="absolute -bottom-2 -right-2 h-8 w-8 rounded-lg bg-card border border-border flex items-center justify-center shadow-nexus-md">
                    <span className="text-body-sm">➕</span>
                  </div>
                </div>
                <h3 className="text-title-sm font-heading font-bold text-foreground mb-2">
                  Canvas Vazio
                </h3>
                <p className="text-body-sm text-muted-foreground leading-relaxed">
                  Arraste blocos da barra lateral ou clique para adicionar ao canvas. Conecte-os
                  para criar seu pipeline de automação.
                </p>
                <p className="text-meta text-primary/60 mt-3">
                  💡 Dica: comece com "Início / Trigger" para definir o ponto de partida
                </p>
              </div>
            </div>
          )}

          {nodes.length > 0 && (
            <CanvasMinimap
              nodes={nodesComStatus}
              edges={edges}
              zoom={zoom}
              scroll={viewport.scroll}
              containerWidth={viewport.containerWidth}
              containerHeight={viewport.containerHeight}
            />
          )}

          <div className="absolute bottom-4 right-4 flex items-center gap-2 bg-card border border-border rounded-lg px-3 py-2 shadow-nexus-md">
            <button
              onClick={() => setZoom((z) => Math.max(0.25, z - 0.1))}
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              −
            </button>
            <span className="text-meta text-muted-foreground w-12 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              onClick={() => setZoom((z) => Math.min(2, z + 0.1))}
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              +
            </button>
            <button
              onClick={() => setZoom(1)}
              className="text-meta text-primary ml-1 hover:underline"
            >
              Reset
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default WorkflowCanvas;

// ═══ Backwards-compatible type exports ═══
export type CanvasNode = {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: Record<string, unknown>;
};

export type CanvasEdge = {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
};
