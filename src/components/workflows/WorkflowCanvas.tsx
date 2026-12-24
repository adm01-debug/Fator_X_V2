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
import {
  executeWorkflow,
  saveWorkflow,
  type WorkflowNode as WorkflowNodeModel,
  type WorkflowEdge,
} from '@/services/workflowsService';
import { toast } from 'sonner';
import { handleKeyboardClick } from "@/lib/a11y";
import { CanvasMinimap } from './CanvasMinimap';

// ═══ Custom Node Component ═══
function WorkflowNode({ data, selected }: { data: WorkflowNodeData; selected: boolean }) {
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
function NodePalette({ onAddNode }: { onAddNode: (type: NodeType) => void }) {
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
function WorkflowToolbar({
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
export function WorkflowCanvas() {
  const store = useWorkflowStore();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [saving, setSaving] = useState(false);
  // Estado do minimapa: scroll do container e tamanho visível (o canvas rola, não usa transform).
  const [viewport, setViewport] = useState({
    scroll: { x: 0, y: 0 },
    containerWidth: 0,
    containerHeight: 0,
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

  const addNode = useCallback(
    (type: NodeType) => {
      const nodeInfo = NODE_TYPES[type];
      const newNode = {
        id: `node_${crypto.randomUUID().slice(0, 8)}`,
        type,
        position: {
          x: 300 + Math.random() * 200,
          y: 100 + store.nodes.length * 120,
        },
        data: {
          label: nodeInfo.label,
          type,
          config: { ...NODE_DEFAULTS[type] },
          status: 'idle' as const,
        },
      };
      store.addNode(newNode);
    },
    [store],
  );

  const handleSave = useCallback(async () => {
    if (store.nodes.length === 0) {
      toast.error('Adicione pelo menos um nó antes de salvar');
      return;
    }
    setSaving(true);
    try {
      // Sem este `saveWorkflow` o botao Salvar so marcava o quadro como
      // "limpo" e nenhum no ia para `workflows.config` — o canvas inteiro se
      // perdia ao recarregar e `handleExecute` nunca destravava.
      const salvo = await saveWorkflow({
        id: store.workflowId ?? undefined,
        name: store.workflowName,
        nodes: store.nodes as unknown as WorkflowNodeModel[],
        edges: store.edges as unknown as WorkflowEdge[],
      });
      store.setWorkflow(salvo.id, salvo.name, store.nodes, store.edges);
      toast.success('Workflow salvo');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro ao salvar workflow');
    } finally {
      setSaving(false);
    }
  }, [store]);

  const handleExecute = useCallback(async () => {
    if (store.nodes.length === 0) return;
    const workflowId = store.workflowId;
    if (!workflowId) {
      toast.error('Salve o workflow antes de executar');
      return;
    }

    store.setExecuting(store.nodes[0]?.id || null);
    try {
      const steps = store.nodes.map((n) => n.data.label) as string[];
      const result = await executeWorkflow(workflowId, store.workflowName, steps);
      toast.success(`Workflow executado: ${result?.stepsExecuted ?? 0} steps concluídos`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro ao executar workflow');
    } finally {
      store.setExecuting(null);
    }
  }, [store]);

  const handleClear = useCallback(() => {
    store.reset();
  }, [store]);

  return (
    <div className="flex flex-col h-full bg-background">
      <WorkflowToolbar
        name={store.workflowName}
        isDirty={store.isDirty}
        isExecuting={store.isExecuting}
        isSaving={saving}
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
              store.addNode({
                id: `node_${crypto.randomUUID().slice(0, 8)}`,
                type,
                position: { x, y },
                data: {
                  label: nodeInfo.label,
                  type,
                  config: { ...NODE_DEFAULTS[type] },
                  status: 'idle',
                },
              });
            }
          }}
        >
          {/* SVG layer for edge connections */}
          <svg
            className="absolute inset-0 pointer-events-none"
            style={{ width: '100%', height: '100%', overflow: 'visible' }}
          >
            {store.edges.map((edge) => {
              const sourceNode = store.nodes.find((n) => n.id === edge.source);
              const targetNode = store.nodes.find((n) => n.id === edge.target);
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
                    strokeDasharray={store.isExecuting ? '6 3' : 'none'}
                  />
                  {/* Arrow head */}
                  <polygon
                    points={`${tx - 4},${ty - 8} ${tx + 4},${ty - 8} ${tx},${ty}`}
                    fill="hsl(var(--primary) / 0.5)"
                  />
                </g>
              );
            })}
          </svg>

          {store.nodes.map((node) => (
            <div
              key={node.id}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Delete') store.removeNode(node.id);
              }}
              className="absolute cursor-move"
              style={{
                left: node.position.x * zoom,
                top: node.position.y * zoom,
                transform: `scale(${zoom})`,
                transformOrigin: 'top left',
              }}
              onClick={() => store.selectNode(node.id)}
            >
              <WorkflowNode
                data={node.data as unknown as WorkflowNodeData}
                selected={store.selectedNodeId === node.id}
              />
            </div>
          ))}

          {store.nodes.length === 0 && (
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

          {store.nodes.length > 0 && (
            <CanvasMinimap
              nodes={store.nodes}
              edges={store.edges}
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
