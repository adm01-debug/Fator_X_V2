/**
 * WorkflowStepRunsPanel — passos das execuções de workflow
 * (`workflow_step_runs`), tabela declarada no schema e que nenhuma página lia
 * (medido em 17/12/2026).
 *
 * A aba Execuções mostrava a execução inteira: deu certo ou não, quanto durou.
 * O passo é onde a resposta mora — qual nó falhou, qual consumiu o tempo e o
 * custo.
 */
import { useQuery } from '@tanstack/react-query';
import { ListOrdered, Loader2, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EstadoObjetoBanco } from '@/components/shared/EstadoObjetoBanco';
import { useWorkspaceId } from '@/hooks/use-data';
import { listarPassosExecucao, passoFalhou } from '@/services/backendGapsService';
import { formatDateTimeCompact } from '@/lib/format';

function quando(iso: string | null): string {
  if (!iso) return '—';
  return formatDateTimeCompact(new Date(iso));
}

export function WorkflowStepRunsPanel({ runId }: { runId?: string }) {
  const { data: workspaceId } = useWorkspaceId();

  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ['workflow-step-runs', workspaceId, runId ?? 'recentes'],
    queryFn: () => listarPassosExecucao(workspaceId as string, runId),
    enabled: Boolean(workspaceId),
    retry: false,
  });

  const linhas = data?.linhas ?? [];
  const temDado = data?.disponibilidade === 'ok' && linhas.length > 0;
  const falhas = linhas.filter(passoFalhou).length;

  return (
    <div className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
          <ListOrdered className="h-4 w-4 text-nexus-purple" />
          {runId ? 'Passos da execução' : 'Passos recentes'}
          {temDado && (
            <>
              <Badge variant="outline" className="text-meta">
                {linhas.length}
              </Badge>
              {falhas > 0 && (
                <Badge variant="destructive" className="text-meta">
                  {falhas} com falha
                </Badge>
              )}
            </>
          )}
        </h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
          aria-label="Recarregar passos de execução"
        >
          {isFetching ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
        </Button>
      </div>

      <EstadoObjetoBanco
        objeto={data?.objeto ?? 'workflow_step_runs'}
        carregando={!workspaceId || isLoading}
        erro={error}
        disponibilidade={data?.disponibilidade}
        vazio={data?.disponibilidade === 'ok' && linhas.length === 0}
        acao="ler os passos"
        textoVazio="Nenhum passo registrado. Cada nó executado por um workflow aparece aqui com tempo, tokens e custo."
      />

      {temDado && (
        <ul className="divide-y divide-border">
          {linhas.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-body-sm font-medium text-foreground truncate">
                  Passo {p.step_order}
                  {p.workflow_step_id ? ` · ${p.workflow_step_id.slice(0, 8)}…` : ''}
                  {!runId && p.workflow_run_id
                    ? ` · execução ${p.workflow_run_id.slice(0, 8)}…`
                    : ''}
                </p>
                <p className="text-meta text-muted-foreground break-words">
                  {p.latency_ms !== null ? `${p.latency_ms} ms` : 'sem latência'}
                  {p.tokens_used !== null ? ` · ${p.tokens_used} tokens` : ''}
                  {p.cost_usd !== null ? ` · US$ ${p.cost_usd.toFixed(4)}` : ''}
                  {` · início ${quando(p.started_at)}`}
                  {p.completed_at ? ` · fim ${quando(p.completed_at)}` : ''}
                  {p.error ? ` · ${p.error}` : ''}
                </p>
              </div>
              <Badge
                variant={passoFalhou(p) ? 'destructive' : 'outline'}
                className="text-meta shrink-0"
              >
                {p.status ?? (passoFalhou(p) ? 'falhou' : 'sem status')}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
