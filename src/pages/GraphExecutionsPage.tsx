import { useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { PaginationControls } from '@/components/shared/PaginationControls';
import { usePaginatedQuery } from '@/hooks/use-paginated-query';
import { RefreshCw, Eye, Clock, DollarSign, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { logger } from '@/lib/logger';
import { formatDistanceToNow } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { formatNumber } from '@/lib/format';
import { StatusBadge } from '@/components/shared/StatusBadge';

const PAGE_SIZE = 20;

interface GraphExecution {
  id: string;
  graph_id: string;
  user_id: string;
  workspace_id: string | null;
  input: string;
  status: string;
  current_node_id: string | null;
  trace: Array<Record<string, unknown>>;
  final_output: string | null;
  total_cost_cents: number;
  error_message: string | null;
  started_at: string;
  ended_at: string | null;
}

const statusColor: Record<string, string> = {
  running: 'bg-nexus-blue/15 text-nexus-blue border-nexus-blue/30',
  completed: 'bg-nexus-green/15 text-nexus-green border-nexus-green/30',
  failed: 'bg-nexus-red/15 text-nexus-red border-nexus-red/30',
  cancelled: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
};

export default function GraphExecutionsPage() {
  const [selected, setSelected] = useState<GraphExecution | null>(null);
  const { data, loading, error, pagination, goToPage, refresh } = usePaginatedQuery<GraphExecution>(
    {
      table: 'graph_executions',
      pageSize: PAGE_SIZE,
      orderBy: 'started_at',
      select: '*',
    },
  );

  const rows = useMemo<GraphExecution[]>(() => (data ?? []) as GraphExecution[], [data]);

  const erroAvisado = useRef<string | null>(null);
  useEffect(() => {
    if (!error || error === erroAvisado.current) return;
    erroAvisado.current = error;
    logger.error('graph_executions.load', { error });
    toast.error('Falha ao carregar execuções');
  }, [error]);

  const totalCost = rows.reduce((s, r) => s + (r.total_cost_cents ?? 0), 0) / 100;
  const running = rows.filter((r) => r.status === 'running').length;
  const failed = rows.filter((r) => r.status === 'failed').length;
  // Os cartões derivados somam a página corrente; só é o total real com uma página só.
  const periodo = pagination.totalPages <= 1 ? 'Total' : 'Nesta página';

  const durationOf = (r: GraphExecution) => {
    if (!r.ended_at) return '—';
    const ms = new Date(r.ended_at).getTime() - new Date(r.started_at).getTime();
    if (ms < 1000) return `${ms}ms`;
    if (ms < 60000) return `${formatNumber(ms / 1000, 1)}s`;
    return `${formatNumber(ms / 60000, 1)}min`;
  };

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <div className="flex items-center justify-between">
        <PageHeader
          title="Execuções de Grafos"
          description="Trilha completa de execução de agent graphs — nós visitados, custos e falhas"
        />
        <Button variant="outline" onClick={() => void refresh()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-body-sm text-muted-foreground">{periodo}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-title-lg font-bold">{pagination.total}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-body-sm text-muted-foreground">Rodando</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-title-lg font-bold text-nexus-blue">{running}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-body-sm text-muted-foreground">Falharam</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-title-lg font-bold text-nexus-red">{failed}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-body-sm text-muted-foreground">Custo Total</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-title-lg font-bold">${formatNumber(totalCost, 4)}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Execuções registradas</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="text-body-sm text-muted-foreground py-8 text-center">Carregando…</div>
          ) : rows.length === 0 ? (
            <div className="text-body-sm text-muted-foreground py-8 text-center">
              Nenhuma execução registrada.
            </div>
          ) : (
            <div className="space-y-2">
              {rows.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col gap-2 sm:flex-row sm:items-center p-3 rounded-md border border-border/40 hover:bg-accent/30 transition-colors"
                >
                  <Badge variant="outline" className={statusColor[r.status] ?? ''}>
                    <StatusBadge status={r.status} />
                  </Badge>
                  <div className="flex-1 min-w-0">
                    <div className="text-body-sm font-medium truncate">
                      {r.input || '(sem input)'}
                    </div>
                    <div className="text-meta text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {durationOf(r)}
                      </span>
                      <span className="flex items-center gap-1">
                        <DollarSign className="h-3 w-3" />$
                        {formatNumber(r.total_cost_cents / 100, 4)}
                      </span>
                      <span>
                        {formatDistanceToNow(new Date(r.started_at), {
                          addSuffix: true,
                          locale: ptBR,
                        })}
                      </span>
                      {r.current_node_id && <span>nó: {r.current_node_id}</span>}
                      {r.error_message && (
                        <span className="text-nexus-red flex items-center gap-1">
                          <AlertCircle className="h-3 w-3" />
                          erro
                        </span>
                      )}
                    </div>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setSelected(r)}>
                    <Eye className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
          {!loading && (
            <PaginationControls
              className="mt-4 border-t border-border/40 pt-3"
              pagination={pagination}
              onPageChange={goToPage}
            />
          )}
        </CardContent>
      </Card>

      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Detalhes da Execução</DialogTitle>
          </DialogHeader>
          {selected && (
            <ScrollArea className="max-h-[70vh]">
              <div className="space-y-4 pr-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-body-sm">
                  <div>
                    <span className="text-muted-foreground">Status:</span>{' '}
                    <StatusBadge status={selected.status} />
                  </div>
                  <div>
                    <span className="text-muted-foreground">Duração:</span> {durationOf(selected)}
                  </div>
                  <div>
                    <span className="text-muted-foreground">Custo:</span> $
                    {formatNumber(selected.total_cost_cents / 100, 4)}
                  </div>
                  <div>
                    <span className="text-muted-foreground">Nó atual:</span>{' '}
                    {selected.current_node_id ?? '—'}
                  </div>
                </div>
                <div>
                  <div className="text-meta font-semibold mb-1 text-muted-foreground">Input</div>
                  <pre className="text-meta bg-muted/40 rounded p-3 whitespace-pre-wrap">
                    {selected.input}
                  </pre>
                </div>
                {selected.final_output && (
                  <div>
                    <div className="text-meta font-semibold mb-1 text-muted-foreground">
                      Output final
                    </div>
                    <pre className="text-meta bg-muted/40 rounded p-3 whitespace-pre-wrap">
                      {selected.final_output}
                    </pre>
                  </div>
                )}
                {selected.error_message && (
                  <div>
                    <div className="text-meta font-semibold mb-1 text-nexus-red">Erro</div>
                    <pre className="text-meta bg-nexus-red/10 border border-nexus-red/30 rounded p-3 whitespace-pre-wrap">
                      {selected.error_message}
                    </pre>
                  </div>
                )}
                <div>
                  <div className="text-meta font-semibold mb-1 text-muted-foreground">
                    Trace ({selected.trace?.length ?? 0} passos)
                  </div>
                  <pre className="text-meta bg-muted/40 rounded p-3 max-h-96 overflow-auto">
                    {JSON.stringify(selected.trace, null, 2)}
                  </pre>
                </div>
              </div>
            </ScrollArea>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
