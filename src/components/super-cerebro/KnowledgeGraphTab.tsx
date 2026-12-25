import { Loader2, Network, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { invokeCerebroBrain } from '@/services/cerebroService';
import { useQuery } from '@tanstack/react-query';
import { KnowledgeGraphSvg } from './KnowledgeGraphSvg';
import { QueryErrorState } from '@/components/shared/QueryErrorState';

interface GraphNode {
  id: string;
  type: string;
  label: string;
  emoji?: string;
  status?: string;
  docs?: number;
  chunks?: number;
  toolType?: string;
  enabled?: boolean;
}

interface GraphEdge {
  source: string;
  target: string;
  label: string;
}

export function KnowledgeGraphTab() {
  const { data, isLoading, refetch, error } = useQuery({
    queryKey: ['cerebro_graph'],
    queryFn: async () => {
      const data = await invokeCerebroBrain({ action: 'knowledge_graph' });
      return data as { nodes: GraphNode[]; edges: GraphEdge[] };
    },
  });

  const erroConsulta = error;
  const recarregar = refetch;

  const nodesByType = (type: string) => data?.nodes?.filter((n) => n.type === type) || [];
  const typeConfig: Record<string, { emoji: string; label: string; color: string }> = {
    agent: { emoji: '🤖', label: 'Agentes', color: 'border-primary/50 bg-primary/5' },
    knowledge_base: {
      emoji: '📚',
      label: 'Bases de Conhecimento',
      color: 'border-nexus-emerald/50 bg-nexus-emerald/5',
    },
    tool: { emoji: '🔧', label: 'Ferramentas', color: 'border-nexus-amber/50 bg-nexus-amber/5' },
    workflow: { emoji: '🔄', label: 'Workflows', color: 'border-nexus-cyan/50 bg-nexus-cyan/5' },
    person: { emoji: '👤', label: 'Pessoas', color: 'border-nexus-blue/50 bg-nexus-blue/5' },
    organization: {
      emoji: '🏢',
      label: 'Empresas',
      color: 'border-nexus-purple/50 bg-nexus-purple/5',
    },
    concept: { emoji: '💡', label: 'Conceitos', color: 'border-nexus-orange/50 bg-nexus-orange/5' },
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
            <Network className="h-4 w-4 text-primary" /> Grafo de Conhecimento
          </h3>
          <p className="text-meta text-muted-foreground mt-0.5">
            Mapa visual de entidades e suas relações no ecossistema
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => refetch()} className="gap-1.5 text-meta">
          <RefreshCw className="h-3.5 w-3.5" /> Atualizar
        </Button>
      </div>

      {erroConsulta ? (
        <QueryErrorState error={erroConsulta} onRetry={recarregar} />
      ) : isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2">
            {Object.entries(typeConfig).map(([type, cfg]) => (
              <div key={type} className={`nexus-card text-center py-2 border ${cfg.color}`}>
                <p className="text-title-sm mb-0.5">{cfg.emoji}</p>
                <p className="text-title-sm font-bold text-foreground">
                  {nodesByType(type).length}
                </p>
                <p className="text-caption text-muted-foreground uppercase font-bold">
                  {cfg.label}
                </p>
              </div>
            ))}
          </div>

          {/* SVG Visualization */}
          {data?.nodes && data.nodes.length > 0 && (
            <div className="nexus-card">
              <h4 className="text-meta font-semibold text-foreground mb-3 flex items-center gap-1.5">
                <Network className="h-3.5 w-3.5" /> Visualização do Grafo
              </h4>
              <KnowledgeGraphSvg nodes={data.nodes} edges={data.edges ?? []} />
            </div>
          )}

          <div className="grid md:grid-cols-2 gap-4">
            {Object.entries(typeConfig).map(([type, cfg]) => {
              const nodes = nodesByType(type);
              if (nodes.length === 0) return null;
              return (
                <div key={type} className="nexus-card">
                  <h4 className="text-meta font-semibold text-foreground mb-3 flex items-center gap-1.5">
                    {cfg.emoji} {cfg.label} ({nodes.length})
                  </h4>
                  <div className="space-y-2 max-h-[200px] overflow-y-auto">
                    {nodes.map((n) => (
                      <div
                        key={n.id}
                        className="flex items-center gap-2 p-2 rounded-lg bg-secondary/30 border border-border/20"
                      >
                        <span className="text-body-sm">{n.emoji || cfg.emoji}</span>
                        <div className="flex-1 min-w-0">
                          <p className="text-meta font-medium text-foreground truncate">
                            {n.label}
                          </p>
                          <p className="text-meta text-muted-foreground">
                            {n.status && <span className="capitalize">{n.status}</span>}
                            {n.docs != null && ` • ${n.docs} docs`}
                            {n.chunks != null && ` • ${n.chunks} chunks`}
                            {n.toolType && ` • ${n.toolType}`}
                            {n.enabled === false && ' • Desabilitado'}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {data?.edges && data.edges.length > 0 && (
            <div className="nexus-card">
              <h4 className="text-meta font-semibold text-foreground mb-3">
                🔗 Relações ({data.edges.length})
              </h4>
              <div className="space-y-1.5 max-h-[150px] overflow-y-auto">
                {data.edges.map((e, i) => {
                  const source = data.nodes?.find((n) => n.id === e.source);
                  const target = data.nodes?.find((n) => n.id === e.target);
                  return (
                    <div
                      key={i}
                      className="flex items-center gap-2 text-meta text-muted-foreground"
                    >
                      <span className="text-foreground font-medium">{source?.label || '?'}</span>
                      <span className="text-primary">→ {e.label} →</span>
                      <span className="text-foreground font-medium">{target?.label || '?'}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
