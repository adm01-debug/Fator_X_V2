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
import { executeWorkflow } from '@/services/workflowsService';
import { toast } from 'sonner';
import { handleKeyboardClick } from '@/lib/a11y';
import { CanvasMinimap } from './CanvasMinimap';
import { Button } from '@/components/ui/button';
import { toastError } from '@/lib/feedback';

// ═══ Custom Node Component ═══
/**
 * Os pontos de conexão eram `<div>` decorativos: `cursor-pointer hover:bg-primary`
 * e nenhum handler, enquanto a aba instruía o usuário a conectar por eles. Agora
 * são botões de verdade, em dois tempos — clique na saída escolhe a origem,
 * clique na entrada fecha a aresta.
 */
function WorkflowNode({
  data,
  selected,
  nodeId,
  ordem,
  pendente,
  onIniciarLigacao,
  onFecharLigacao,
  onSelecionar,
  onRemover,
}: {
  data: WorkflowNodeData;
  selected: boolean;
  nodeId: string;
  ordem: number;
  pendente: { nodeId: string; handle?: string } | null;
  onIniciarLigacao: (nodeId: string, handle?: string) => void;
  onFecharLigacao: (nodeId: string) => void;
  onSelecionar: () => void;
  onRemover: () => void;
}) {
  const nodeInfo = NODE_TYPES[data.type];
  // Dois blocos do mesmo tipo têm o mesmo rótulo, e os nomes acessíveis dos
  // pontos colidiam ("Saída de Agente" duas vezes). A ordem no canvas desempata.
  const nome = `${data.label || nodeInfo.label} (bloco ${ordem})`;
  const ehOrigemPendente = pendente?.nodeId === nodeId;
  const aguardandoDestino = !!pendente && !ehOrigemPendente;
  const classeSaida = (cor: string) =>
    `absolute -bottom-2 w-4 h-4 bg-card border-2 rounded-full cursor-pointer transition-colors ` +
    `focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${cor}`;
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
      {/* O wrapper externo era role="button" tabIndex={0} e envolvia os pontos de
          conexão: botão dentro de botão, que o axe acusa como nested-interactive
          (serious, WCAG 4.1.2), e Delete com foco num ponto apagava o bloco todo.
          O alvo de teclado passou a ser este cabeçalho, irmão dos pontos. */}
      <button
        type="button"
        aria-pressed={selected}
        aria-label={`Selecionar ${nome}. Delete remove o bloco.`}
        onClick={(e) => {
          e.stopPropagation();
          onSelecionar();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Delete') {
            e.preventDefault();
            onRemover();
          }
        }}
        className="flex w-full items-center gap-2 mb-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
      >
        <span className="text-title-sm">{nodeInfo.icon}</span>
        <span className="text-body-sm font-semibold text-foreground truncate">
          {data.label || nodeInfo.label}
        </span>
      </button>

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
        <button
          type="button"
          aria-label={
            aguardandoDestino
              ? `Ligar a saída selecionada à entrada de ${nome}`
              : `Entrada de ${nome}`
          }
          title={aguardandoDestino ? 'Clique para fechar a ligação aqui' : 'Entrada'}
          onClick={(e) => {
            e.stopPropagation();
            onFecharLigacao(nodeId);
          }}
          className={
            `absolute -top-2 left-1/2 -translate-x-1/2 w-4 h-4 bg-card border-2 border-primary ` +
            `rounded-full cursor-pointer hover:bg-primary transition-colors focus:outline-none ` +
            `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ` +
            (aguardandoDestino ? 'ring-2 ring-primary animate-pulse' : '')
          }
        />
      )}

      {data.type === 'condition' ? (
        <>
          <button
            type="button"
            aria-label={`Saída "Sim" de ${nome}`}
            title="Sim"
            aria-pressed={ehOrigemPendente && pendente?.handle === 'sim'}
            onClick={(e) => {
              e.stopPropagation();
              onIniciarLigacao(nodeId, 'sim');
            }}
            className={`${classeSaida('border-nexus-emerald hover:bg-nexus-emerald')} left-1/3 -translate-x-1/2 ${
              ehOrigemPendente && pendente?.handle === 'sim'
                ? 'bg-nexus-emerald ring-2 ring-ring'
                : ''
            }`}
          />
          <button
            type="button"
            aria-label={`Saída "Não" de ${nome}`}
            title="Não"
            aria-pressed={ehOrigemPendente && pendente?.handle === 'nao'}
            onClick={(e) => {
              e.stopPropagation();
              onIniciarLigacao(nodeId, 'nao');
            }}
            className={`${classeSaida('border-destructive hover:bg-destructive')} left-2/3 -translate-x-1/2 ${
              ehOrigemPendente && pendente?.handle === 'nao'
                ? 'bg-destructive ring-2 ring-ring'
                : ''
            }`}
          />
        </>
      ) : data.type !== 'output' ? (
        <button
          type="button"
          aria-label={`Saída de ${nome}`}
          title="Saída — clique para começar uma ligação"
          aria-pressed={ehOrigemPendente}
          onClick={(e) => {
            e.stopPropagation();
            onIniciarLigacao(nodeId);
          }}
          className={`${classeSaida('border-nexus-emerald hover:bg-nexus-emerald')} left-1/2 -translate-x-1/2 ${
            ehOrigemPendente ? 'bg-nexus-emerald ring-2 ring-ring' : ''
          }`}
        />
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
                  type="button"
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
  onSave,
  onExecute,
  onClear,
}: {
  name: string;
  isDirty: boolean;
  isExecuting: boolean;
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
          type="button"
          onClick={onClear}
          className="px-3 py-1.5 text-meta text-muted-foreground hover:text-foreground border border-border rounded-lg hover:bg-secondary transition-colors"
        >
          Limpar
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={!isDirty}
          className="px-3 py-1.5 text-meta text-foreground bg-secondary rounded-lg hover:bg-secondary/80 disabled:opacity-50 transition-colors"
        >
          💾 Salvar
        </button>
        <Button
          type="button"
          onClick={onExecute}
          disabled={isExecuting}
          variant="gradient"
          size="sm"
          className="text-meta"
        >
          {isExecuting ? '⏳ Executando...' : '▶️ Executar'}
        </Button>
      </div>
    </div>
  );
}

// ═══ Main Canvas ═══
export function WorkflowCanvas() {
  const store = useWorkflowStore();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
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

  // Ligação em dois tempos: clique na saída guarda a origem, clique na entrada
  // fecha a aresta. Esc ou clique no vazio cancela.
  const [pendente, setPendente] = useState<{ nodeId: string; handle?: string } | null>(null);

  const iniciarLigacao = useCallback((nodeId: string, handle?: string) => {
    setPendente((atual) =>
      atual && atual.nodeId === nodeId && atual.handle === handle ? null : { nodeId, handle },
    );
  }, []);

  const fecharLigacao = useCallback(
    (alvo: string) => {
      if (!pendente) {
        toast.info('Clique primeiro na saída do bloco de origem (o ponto de baixo).');
        return;
      }
      // `pendente` é estado local: apagar o bloco de origem (Delete) ou Limpar
      // (reset) mexe só no store e deixa a origem pendente apontando para um id
      // que não existe mais. Sem esta guarda a aresta entrava no store, o SVG a
      // descartava (`!sourceNode` adiante) e ela ficava invisível e insuprimível.
      if (!store.nodes.some((n) => n.id === pendente.nodeId)) {
        toast.error('O bloco de origem não existe mais. Escolha a saída de novo.');
        setPendente(null);
        return;
      }
      if (pendente.nodeId === alvo) {
        toast.error('Um bloco não pode se ligar a si mesmo.');
        setPendente(null);
        return;
      }
      const jaExiste = store.edges.some(
        (e) =>
          e.source === pendente.nodeId &&
          e.target === alvo &&
          (e.sourceHandle ?? undefined) === pendente.handle,
      );
      if (jaExiste) {
        toast.info('Essa ligação já existe.');
        setPendente(null);
        return;
      }
      store.addEdge({
        id: `edge_${crypto.randomUUID().slice(0, 8)}`,
        source: pendente.nodeId,
        target: alvo,
        ...(pendente.handle ? { sourceHandle: pendente.handle } : {}),
      });
      setPendente(null);
    },
    [pendente, store],
  );

  const removerLigacao = useCallback(
    (edgeId: string) => {
      store.removeEdge(edgeId);
    },
    [store],
  );

  useEffect(() => {
    if (!pendente) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendente(null);
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [pendente]);

  const handleSave = useCallback(async () => {
    store.markClean();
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
      const passos = result?.stepsExecuted ?? 0;
      if (result?.viaFallback) {
        const custo = result.cost ? ` · US$ ${result.cost.toFixed(4)}` : '';
        toast.warning(
          `Motor de workflow indisponível — executado em modo degradado: ${passos} etapas por LLM${custo}. O resultado não seguiu a configuração dos blocos.`,
        );
      } else {
        toast.success(`Workflow executado: ${passos} steps concluídos`);
      }
    } catch (e) {
      toastError('executar workflow', e);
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
        onSave={handleSave}
        onExecute={handleExecute}
        onClear={handleClear}
      />

      <div className="flex flex-1 overflow-hidden">
        <NodePalette onAddNode={addNode} />

        <div
          role="button"
          tabIndex={0}
          onKeyDown={handleKeyboardClick}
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
          {/* Cancelar a ligação em curso clicando no vazio. É um botão irmão dos
              nós (não ancestral), renderizado só enquanto há ligação pendente,
              em vez de um onClick no container: a área de arrasto não é um
              controle, e um handler nela acusa no-static-element-interactions. */}
          {pendente && (
            <button
              type="button"
              aria-label="Cancelar a ligação em curso"
              onClick={() => setPendente(null)}
              className="absolute inset-0 w-full h-full cursor-default focus:outline-none"
            />
          )}

          {/* SVG layer for edge connections */}
          <svg
            className="absolute inset-0 pointer-events-none"
            style={{ width: '100%', height: '100%', overflow: 'visible' }}
          >
            {store.edges.map((edge) => {
              const sourceNode = store.nodes.find((n) => n.id === edge.source);
              const targetNode = store.nodes.find((n) => n.id === edge.target);
              if (!sourceNode || !targetNode) return null;

              // A saída da condição fica em left-1/3 ('sim') ou left-2/3 ('nao'):
              // usar sempre o centro fazia as duas curvas coincidirem pixel a pixel,
              // com rótulo idêntico — o usuário via uma linha e removia a outra.
              const deslocamento =
                edge.sourceHandle === 'sim' ? 66 : edge.sourceHandle === 'nao' ? 133 : 100;
              const sx = (sourceNode.position.x + deslocamento) * zoom;
              const sy = (sourceNode.position.y + 40) * zoom; // bottom of node
              const tx = (targetNode.position.x + 100) * zoom;
              const ty = targetNode.position.y * zoom; // top of node
              const cy1 = sy + 40 * zoom;
              const cy2 = ty - 40 * zoom;

              const curva = `M ${sx} ${sy} C ${sx} ${cy1}, ${tx} ${cy2}, ${tx} ${ty}`;
              const ramo =
                edge.sourceHandle === 'sim' ? 'Sim: ' : edge.sourceHandle === 'nao' ? 'Não: ' : '';
              const rotulo = `${ramo}${sourceNode.data.label ?? sourceNode.id} → ${
                targetNode.data.label ?? targetNode.id
              }`;

              return (
                <g key={edge.id}>
                  {/* Alvo de clique largo e invisível: o traço de 2px é fino demais
                      para acertar, e o grupo SVG é pointer-events-none. */}
                  <path
                    d={curva}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                    className="pointer-events-auto cursor-pointer"
                    role="button"
                    tabIndex={0}
                    aria-label={`Remover ligação ${rotulo}`}
                    onClick={() => removerLigacao(edge.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        removerLigacao(edge.id);
                      }
                    }}
                  >
                    <title>{`Remover ligação ${rotulo}`}</title>
                  </path>
                  <path
                    d={curva}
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

          {store.nodes.map((node, indice) => (
            <div
              key={node.id}
              className="absolute cursor-move"
              style={{
                left: node.position.x * zoom,
                top: node.position.y * zoom,
                transform: `scale(${zoom})`,
                transformOrigin: 'top left',
              }}
            >
              <WorkflowNode
                data={node.data as unknown as WorkflowNodeData}
                selected={store.selectedNodeId === node.id}
                nodeId={node.id}
                ordem={indice + 1}
                pendente={pendente}
                onIniciarLigacao={iniciarLigacao}
                onFecharLigacao={fecharLigacao}
                onSelecionar={() => store.selectNode(node.id)}
                onRemover={() => store.removeNode(node.id)}
              />
            </div>
          ))}

          {store.nodes.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center max-w-sm">
                <div className="relative mx-auto mb-6 h-24 w-24 rounded-xl bg-gradient-to-br from-primary/10 to-accent/10 border border-dashed border-primary/30 flex items-center justify-center">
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
              type="button"
              onClick={() => setZoom((z) => Math.max(0.25, z - 0.1))}
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              −
            </button>
            <span className="text-meta text-muted-foreground w-12 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2, z + 0.1))}
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              +
            </button>
            <button
              type="button"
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
