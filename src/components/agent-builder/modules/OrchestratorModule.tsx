import { useCallback, useEffect, useState } from 'react';
import { logger } from '@/lib/logger';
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
} from 'reactflow';
import 'reactflow/dist/style.css';
import dagre from 'dagre';
import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import {
  useAgentWorkflows,
  useWorkflowRuns,
  runWorkflow,
  type AgentWorkflow,
} from '@/hooks/useAgentWorkflows';
import { useWorkspaceId } from '@/hooks/use-data';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Plus, Save, Play, Trash2, Loader2, BookOpen, Wand2, LayoutDashboard } from 'lucide-react';
import { nodeTypes, NODE_PALETTE } from '../orchestrator/nodes/CustomNodes';
import { toast } from 'sonner';
import { SectionTitle } from '../ui';
import { documentarFluxo } from '@/lib/agentBlueprint';

export function OrchestratorModule() {
  const agent = useAgentBuilderStore((s) => s.agent);
  const { data: workspaceId } = useWorkspaceId();
  const { workflows, createWorkflow, updateWorkflow, deleteWorkflow } = useAgentWorkflows(agent.id);

  const [activeId, setActiveId] = useState<string | null>(null);
  const active = workflows.data?.find((w) => w.id === activeId);
  const { data: runs } = useWorkflowRuns(activeId || undefined);

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [testInput, setTestInput] = useState('');
  const [running, setRunning] = useState(false);
  const [isGeneratingDoc, setIsGeneratingDoc] = useState(false);
  const [autoDoc, setAutoDoc] = useState<string | null>(null);

  useEffect(() => {
    const wf = workflows.data?.find((w) => w.id === activeId);
    if (wf) {
      setNodes((wf.nodes as unknown as Node[]) || []);
      setEdges((wf.edges as unknown as Edge[]) || []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: run-on-mount/derived deps; adding unstable deps would loop
  }, [activeId]);

  const onConnect = useCallback((c: Connection) => setEdges((eds) => addEdge(c, eds)), [setEdges]);

  const addNode = (type: string) => {
    const id = `${type}_${Date.now()}`;
    const palette = NODE_PALETTE.find((p) => p.type === type);
    setNodes((nds) => [
      ...nds,
      {
        id,
        type,
        position: { x: 100 + nds.length * 60, y: 100 + nds.length * 40 },
        data: { label: palette?.label },
      },
    ]);
  };

  const handleSave = () => {
    if (!active) return;
    updateWorkflow.mutate({ id: active.id, nodes, edges });
  };

  const handleRun = async () => {
    if (!active) return;
    setRunning(true);
    try {
      let parsed: unknown = testInput;
      try {
        parsed = JSON.parse(testInput);
      } catch {
        /* not JSON: keep raw text */
      }
      const result = await runWorkflow(active.id, parsed);
      toast.success('Execução concluída');
      logger.info('Workflow execution result', { workflow_id: active.id, result });
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Falha na execução');
    } finally {
      setRunning(false);
    }
  };

  /**
   * Antes isto era `setTimeout(2000)` + frases montadas por `includes()`: o
   * texto saía igual para fluxos diferentes. Agora o modelo lê o grafo e, se
   * falhar, a tela diz que veio do próprio grafo — não finge IA.
   */
  const handleGenerateDoc = async () => {
    if (!active || nodes.length === 0) return;
    setIsGeneratingDoc(true);
    try {
      const resultado = await documentarFluxo({
        nome: active.name,
        nos: nodes.map((n) => ({
          id: n.id,
          type: n.type ?? null,
          label: typeof n.data?.label === 'string' ? n.data.label : null,
        })),
        ligacoes: edges.map((e) => ({ source: e.source, target: e.target })),
      });
      setAutoDoc(resultado.documentacao);
      if (resultado.pelaIa) toast.success('Documentação gerada pelo modelo.');
      else toast.warning(`Documentação tirada do próprio grafo: ${resultado.motivoQueda}`);
    } catch (e) {
      logger.error('documentar fluxo falhou', e);
      toast.error('Erro ao gerar documentação');
    } finally {
      setIsGeneratingDoc(false);
    }
  };

  const onLayout = useCallback(() => {
    const dagreGraph = new dagre.graphlib.Graph();
    dagreGraph.setDefaultEdgeLabel(() => ({}));
    dagreGraph.setGraph({ rankdir: 'LR' }); // Left to Right layout

    nodes.forEach((node) => {
      dagreGraph.setNode(node.id, { width: 172, height: 36 });
    });

    edges.forEach((edge) => {
      dagreGraph.setEdge(edge.source, edge.target);
    });

    dagre.layout(dagreGraph);

    setNodes((nds) =>
      nds.map((node) => {
        const nodeWithPosition = dagreGraph.node(node.id);
        return {
          ...node,
          position: {
            x: nodeWithPosition.x - 172 / 2,
            y: nodeWithPosition.y - 36 / 2,
          },
        };
      }),
    );
  }, [nodes, edges, setNodes]);

  const handleCreate = () => {
    if (!workspaceId) return toast.error('Sem workspace ativo');
    const name = prompt('Nome do workflow?');
    if (!name) return;
    createWorkflow.mutate(
      { name, workspace_id: workspaceId },
      {
        onSuccess: (w: { id: string }) => setActiveId(w.id),
      },
    );
  };

  if (!agent.id) {
    return (
      <div className="text-center py-12 text-muted-foreground text-body-sm">
        Salve o agente primeiro para criar workflows visuais.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionTitle
        icon="🎨"
        title="Visual Orchestrator"
        subtitle="Construa fluxos multi-agente arrastando blocos."
      />

      <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-4">
        {/* Sidebar — workflows + palette */}
        <div className="space-y-4">
          <Card className="p-3">
            <div className="flex items-center justify-between mb-2">
              <p className="text-meta font-semibold">Workflows</p>
              <Button size="sm" variant="ghost" onClick={handleCreate}>
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
            <div className="space-y-1 max-h-[180px] overflow-y-auto">
              {workflows.data?.length === 0 && (
                <p className="text-meta text-muted-foreground py-2 text-center">Nenhum workflow</p>
              )}
              {workflows.data?.map((w: AgentWorkflow) => (
                <button
                  key={w.id}
                  onClick={() => setActiveId(w.id)}
                  className={`w-full text-left px-2 py-1.5 rounded text-meta flex items-center justify-between group ${
                    activeId === w.id ? 'bg-primary/10 text-primary' : 'hover:bg-muted'
                  }`}
                >
                  <span className="truncate">{w.name}</span>
                  <Trash2
                    className="h-3 w-3 opacity-0 group-hover:opacity-100 text-destructive"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (confirm('Remover?')) deleteWorkflow.mutate(w.id);
                    }}
                  />
                </button>
              ))}
            </div>
          </Card>

          {active && (
            <Card className="p-3">
              <p className="text-meta font-semibold mb-2">Paleta de Nós</p>
              <div className="space-y-1">
                {NODE_PALETTE.map((p) => (
                  <button
                    key={p.type}
                    onClick={() => addNode(p.type)}
                    className="w-full text-left px-2 py-1.5 rounded text-meta hover:bg-muted flex items-center gap-2"
                  >
                    <span>{p.icon}</span>
                    <div className="flex-1">
                      <div className="font-medium">{p.label}</div>
                      <div className="text-meta text-muted-foreground">{p.desc}</div>
                    </div>
                  </button>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* Canvas */}
        <div className="space-y-3">
          {active ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <Input
                    value={active.name}
                    onChange={(e) => updateWorkflow.mutate({ id: active.id, name: e.target.value })}
                    className="max-w-xs h-8 text-body-sm"
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 text-meta text-primary gap-1.5"
                    onClick={handleGenerateDoc}
                    disabled={isGeneratingDoc}
                  >
                    {isGeneratingDoc ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Wand2 className="h-3 w-3" />
                    )}
                    Documentar Fluxo
                  </Button>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={onLayout}
                    title="Organizar Automaticamente"
                  >
                    <LayoutDashboard className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="outline" onClick={handleSave}>
                    <Save className="h-3.5 w-3.5 mr-1" /> Salvar
                  </Button>
                  <Button size="sm" onClick={handleRun} disabled={running}>
                    {running ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5 mr-1" />
                    )}
                    Executar
                  </Button>
                </div>
              </div>

              {autoDoc && (
                <Card className="bg-primary/5 border-primary/20 p-3 animate-in fade-in slide-in-from-top-1 duration-300">
                  <div className="flex items-center gap-2 mb-1.5">
                    <BookOpen className="h-3.5 w-3.5 text-primary" />
                    <span className="text-meta font-bold text-primary uppercase">
                      Documentação do Fluxo
                    </span>
                    <button
                      onClick={() => setAutoDoc(null)}
                      className="ml-auto text-muted-foreground hover:text-foreground"
                    >
                      <Plus className="h-3 w-3 rotate-45" />
                    </button>
                  </div>
                  <p className="whitespace-pre-wrap text-meta text-foreground leading-relaxed">
                    {autoDoc}
                  </p>
                </Card>
              )}

              <div className="h-[480px] rounded-lg border bg-muted/20">
                <ReactFlow
                  nodes={nodes}
                  edges={edges}
                  onNodesChange={onNodesChange}
                  onEdgesChange={onEdgesChange}
                  onConnect={onConnect}
                  nodeTypes={nodeTypes}
                  fitView
                >
                  <Background />
                  <Controls />
                  <MiniMap />
                </ReactFlow>
              </div>

              <Card className="p-3">
                <p className="text-meta font-semibold mb-2">Input de Teste (JSON ou texto)</p>
                <Textarea
                  value={testInput}
                  onChange={(e) => setTestInput(e.target.value)}
                  rows={2}
                  className="text-meta font-mono"
                  placeholder='Ex: "Olá" ou {"query":"..."}'
                />
              </Card>

              <Card className="p-3">
                <p className="text-meta font-semibold mb-2">
                  Histórico de Runs ({runs?.length || 0})
                </p>
                <div className="space-y-1 max-h-[200px] overflow-y-auto">
                  {runs?.length === 0 && (
                    <p className="text-meta text-muted-foreground">Sem execuções</p>
                  )}
                  {runs?.map((r) => (
                    <div
                      key={r.id}
                      className="text-meta flex items-center justify-between p-2 rounded bg-muted/40"
                    >
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            r.status === 'completed'
                              ? 'default'
                              : r.status === 'failed'
                                ? 'destructive'
                                : 'secondary'
                          }
                        >
                          {r.status}
                        </Badge>
                        <span className="text-muted-foreground">
                          {new Date(r.started_at).toLocaleString('pt-BR')}
                        </span>
                      </div>
                      <span className="text-muted-foreground">{r.trace?.length || 0} nós</span>
                    </div>
                  ))}
                </div>
              </Card>
            </>
          ) : (
            <div className="h-[480px] rounded-lg border border-dashed flex items-center justify-center text-muted-foreground text-body-sm">
              Selecione ou crie um workflow para começar
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
