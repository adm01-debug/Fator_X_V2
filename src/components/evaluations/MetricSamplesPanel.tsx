/**
 * MetricSamplesPanel — amostras de score por métrica (`eval_runs`), tabela
 * declarada no schema e que nenhuma página lia (medido em 17/12/2026).
 *
 * Não confundir com `evaluation_runs`, que a aba Execuções já mostra: aquela é
 * execução de suíte (`name`, `pass_rate`, `test_cases`); esta é amostragem por
 * métrica (`metric_type`, `scores`, `sample_count`) — as duas existem e medem
 * coisas diferentes.
 */
import { useQuery } from '@tanstack/react-query';
import { Loader2, RefreshCw, Sigma } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EstadoObjetoBanco } from '@/components/shared/EstadoObjetoBanco';
import { useWorkspaceId } from '@/hooks/use-data';
import { listarAmostrasDeMetrica, mediaDosScores } from '@/services/backendGapsService';
import { formatDateTimeCompact } from '@/lib/format';

function quando(iso: string | null): string {
  if (!iso) return '—';
  return formatDateTimeCompact(new Date(iso));
}

export function MetricSamplesPanel() {
  const { data: workspaceId } = useWorkspaceId();

  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ['eval-runs', workspaceId],
    queryFn: () => listarAmostrasDeMetrica(workspaceId as string),
    enabled: Boolean(workspaceId),
    retry: false,
  });

  const linhas = data?.linhas ?? [];
  const temDado = data?.disponibilidade === 'ok' && linhas.length > 0;

  return (
    <div className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
          <Sigma className="h-4 w-4 text-nexus-cyan" /> Amostras por métrica
          {temDado && (
            <Badge variant="outline" className="text-meta">
              {linhas.length}
            </Badge>
          )}
        </h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
          aria-label="Recarregar amostras por métrica"
        >
          {isFetching ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
        </Button>
      </div>

      <EstadoObjetoBanco
        objeto={data?.objeto ?? 'eval_runs'}
        carregando={!workspaceId || isLoading}
        erro={error}
        disponibilidade={data?.disponibilidade}
        vazio={data?.disponibilidade === 'ok' && linhas.length === 0}
        acao="ler as amostras"
        textoVazio="Nenhuma amostra de métrica registrada. Isto é diferente das execuções de suíte na aba Execuções."
      />

      {temDado && (
        <ul className="divide-y divide-border">
          {linhas.map((a) => {
            const media = mediaDosScores(a.scores);
            return (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-body-sm font-medium text-foreground truncate">
                    {a.metric_type ?? 'métrica não informada'}
                    {a.agent_id ? ` · agente ${a.agent_id.slice(0, 8)}…` : ''}
                  </p>
                  <p className="text-meta text-muted-foreground">
                    {a.sample_count} amostra{a.sample_count === 1 ? '' : 's'} ·{' '}
                    {quando(a.created_at)}
                  </p>
                </div>
                <Badge
                  variant={media !== null && media < 0.5 ? 'destructive' : 'outline'}
                  className="text-meta shrink-0"
                >
                  {media !== null ? `média ${media.toFixed(3)}` : 'sem score numérico'}
                </Badge>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
