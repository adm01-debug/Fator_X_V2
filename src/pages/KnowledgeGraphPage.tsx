import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Network, Loader2, RefreshCw, AlertCircle } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { SemanticRelationsPanel } from '@/components/knowledge/SemanticRelationsPanel';
import { invokeCerebroBrain } from '@/services/cerebroService';
import { KnowledgeGraphSvg } from '@/components/super-cerebro/KnowledgeGraphSvg';
import { caminhoMaisCurto, vizinhos } from '@/lib/grafo-vizinhanca';

interface GraphNode {
  id: string;
  type: string;
  label: string;
  emoji?: string;
  status?: string;
  toolType?: string;
  enabled?: boolean;
}

interface GraphEdge {
  source: string;
  target: string;
  label: string;
}

const TYPE_LABELS: Record<string, string> = {
  agent: 'Agentes',
  knowledge_base: 'Bases de Conhecimento',
  tool: 'Ferramentas',
  workflow: 'Workflows',
  person: 'Pessoas',
  organization: 'Empresas',
  concept: 'Conceitos',
};

/**
 * Antes esta pagina exibia 5 entidades e 4 relacoes fixas no codigo, com
 * contadores inventados (2.847 entidades) e um botao "Executar" que apenas
 * disparava um toast. O backend real ja existia: cerebro-brain
 * action=knowledge_graph devolve nos e arestas montados a partir de agents,
 * knowledge_bases, tool_integrations, workflows, workflow_steps,
 * knowledge_entities e knowledge_relations.
 */
export default function KnowledgeGraphPage() {
  const [filter, setFilter] = useState('');
  const [origem, setOrigem] = useState('');
  const [destino, setDestino] = useState('');

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['knowledge_graph_page'],
    queryFn: async () => {
      const res = await invokeCerebroBrain({ action: 'knowledge_graph' });
      return res as { nodes: GraphNode[]; edges: GraphEdge[] };
    },
    staleTime: 60_000,
  });

  const nodes = useMemo(() => data?.nodes ?? [], [data?.nodes]);
  const edges = useMemo(() => data?.edges ?? [], [data?.edges]);

  const term = filter.trim().toLowerCase();
  const visibleNodes = useMemo(
    () => (term ? nodes.filter((n) => n.label.toLowerCase().includes(term)) : nodes),
    [nodes, term],
  );

  const counts = useMemo(() => {
    const byType: Record<string, number> = {};
    for (const n of nodes) byType[n.type] = (byType[n.type] ?? 0) + 1;
    return byType;
  }, [nodes]);

  const relationsByType = useMemo(() => {
    const byLabel: Record<string, number> = {};
    for (const e of edges) byLabel[e.label] = (byLabel[e.label] ?? 0) + 1;
    return Object.entries(byLabel)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
  }, [edges]);

  const density = nodes.length > 0 ? (edges.length / nodes.length).toFixed(2) : '0';
  const medido = (valor: number | string) => (data ? valor : '—');

  const nomePorId = useMemo(() => new Map(nodes.map((n) => [n.id, n.label])), [nodes]);
  const nome = (id: string) => nomePorId.get(id) ?? 'Entidade fora do grafo';
  const ligadas = useMemo(() => (origem ? vizinhos(edges, origem) : []), [edges, origem]);
  const caminho = useMemo(
    () => (origem && destino ? caminhoMaisCurto(edges, origem, destino) : null),
    [edges, origem, destino],
  );

  return (
    <div className="container mx-auto p-6 space-y-6 animate-fade-in">
      <header className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Network className="h-8 w-8 text-primary" />
            <h1 className="text-3xl font-bold text-foreground">
              Knowledge Graph
            </h1>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="gap-2"
          >
            {isFetching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Atualizar
          </Button>
        </div>
        <p className="text-muted-foreground">
          Grafo de entidades e relações do workspace: agentes, bases de conhecimento, ferramentas,
          workflows e entidades de domínio.
        </p>
      </header>

      <SemanticRelationsPanel />

      {isError && (
        <Card className="border-destructive/40">
          <CardContent className="pt-6 flex items-start gap-3 text-destructive">
            <AlertCircle className="h-5 w-5 mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">Não foi possível carregar o grafo</p>
              <p className="text-body-sm text-muted-foreground">
                {(error as Error)?.message || 'Falha ao chamar cerebro-brain.'}
              </p>
              <Button variant="outline" size="sm" className="mt-2" onClick={() => refetch()}>
                Tentar de novo
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-6">
            <p className="text-body-sm text-muted-foreground">Entidades</p>
            <p className="text-2xl font-bold">{medido(nodes.length)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-body-sm text-muted-foreground">Relações</p>
            <p className="text-2xl font-bold">{medido(edges.length)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-body-sm text-muted-foreground">Tipos</p>
            <p className="text-2xl font-bold">{medido(Object.keys(counts).length)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-body-sm text-muted-foreground">Relações por entidade</p>
            <p className="text-2xl font-bold">{medido(density)}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Mapa</CardTitle>
          <CardDescription>
            Visão do grafo completo, distribuída em anéis por tipo de entidade.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : !data ? (
            <p className="text-body-sm text-muted-foreground text-center py-12">
              Sem leitura do grafo.
            </p>
          ) : nodes.length === 0 ? (
            <p className="text-body-sm text-muted-foreground text-center py-12">
              Nenhuma entidade no grafo deste workspace ainda. Agentes, bases e ferramentas aparecem
              aqui assim que forem criados.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <KnowledgeGraphSvg nodes={nodes} edges={edges} width={900} height={520} />
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Entidades</CardTitle>
            <CardDescription>Filtra por nome dentro do grafo carregado.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <Input
                placeholder="Filtrar por nome..."
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </div>
            <div className="space-y-2 max-h-[320px] overflow-y-auto">
              {visibleNodes.length === 0 ? (
                <p className="text-body-sm text-muted-foreground py-6 text-center">
                  {!data
                    ? 'Sem leitura do grafo.'
                    : nodes.length === 0
                    ? 'Sem entidades.'
                    : 'Nenhuma entidade corresponde ao filtro.'}
                </p>
              ) : (
                visibleNodes.map((n) => (
                  <div
                    key={n.id}
                    className="flex items-center justify-between p-3 border border-border rounded-lg hover:border-primary/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{n.label}</p>
                      <Badge variant="secondary" className="text-meta">
                        {TYPE_LABELS[n.type] ?? n.type}
                      </Badge>
                    </div>
                    <span className="text-body-sm text-muted-foreground shrink-0">
                      {edges.filter((e) => e.source === n.id || e.target === n.id).length} relações
                    </span>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Relações por tipo</CardTitle>
            <CardDescription>Distribuição das arestas do grafo.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {relationsByType.length === 0 ? (
              <p className="text-body-sm text-muted-foreground py-6 text-center">
                {data ? 'Sem relações registradas.' : 'Sem leitura do grafo.'}
              </p>
            ) : (
              relationsByType.map(([label, count]) => (
                <div
                  key={label}
                  className="flex items-center justify-between p-3 border border-border rounded-lg"
                >
                  <Badge variant="outline" className="text-meta">
                    {label}
                  </Badge>
                  <span className="font-semibold">{count}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {nodes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Vizinhança e caminho</CardTitle>
            <CardDescription>
              Escolha uma entidade para ver a que ela está ligada e, se quiser, outra para achar o
              caminho mais curto entre as duas.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <Select value={origem} onValueChange={setOrigem}>
                <SelectTrigger aria-label="Entidade">
                  <SelectValue placeholder="Entidade" />
                </SelectTrigger>
                <SelectContent>
                  {nodes.map((n) => (
                    <SelectItem key={n.id} value={n.id}>
                      {n.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={destino} onValueChange={setDestino}>
                <SelectTrigger aria-label="Caminho até">
                  <SelectValue placeholder="Caminho até…" />
                </SelectTrigger>
                <SelectContent>
                  {nodes
                    .filter((n) => n.id !== origem)
                    .map((n) => (
                      <SelectItem key={n.id} value={n.id}>
                        {n.label}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            {origem && destino && destino !== origem && (
              <p className="text-body-sm">
                {caminho
                  ? [nome(origem), ...caminho.map((p) => `(${p.label}) ${nome(p.id)}`)].join(' → ')
                  : 'Não há caminho entre as duas entidades.'}
              </p>
            )}
            {origem && (
              <ul className="space-y-1 text-body-sm">
                {ligadas.length === 0 ? (
                  <li className="text-muted-foreground">Esta entidade não tem relações.</li>
                ) : (
                  ligadas.map((v, i) => (
                    <li key={`${v.id}-${i}`}>
                      <Badge variant="outline" className="text-meta mr-2">
                        {v.label}
                      </Badge>
                      {nome(v.id)}
                    </li>
                  ))
                )}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
