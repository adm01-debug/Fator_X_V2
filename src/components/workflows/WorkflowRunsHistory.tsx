import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Loader2, History } from 'lucide-react';
import { listWorkflowRuns } from '@/services/workflowsService';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { WorkflowTimeTravelPanel } from './WorkflowTimeTravelPanel';

export function WorkflowRunsHistory() {
  const [executionAberta, setExecutionAberta] = useState<string | null>(null);
  const {
    data: runs = [],
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['workflow_runs'],
    queryFn: () => listWorkflowRuns(),
  });
  const erroConsulta = error;
  const recarregar = refetch;

  if (isLoading)
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-4 w-4" className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  if (erroConsulta)
    return (
      <div className="py-8">
        <QueryErrorState className="h-4 w-4" error={erroConsulta} onRetry={recarregar} />
      </div>
    );
  if (runs.length === 0)
    return (
      <div className="text-center py-12 text-body-sm text-muted-foreground">
        Nenhuma execução registrada. Execute um workflow salvo no banco.
      </div>
    );

  return (
    <div className="space-y-3">
      {runs.map((run) => {
        const wfData = run.workflows;
        return (
          <div key={String(run.id)} className="nexus-card">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-body-sm font-semibold text-foreground">
                  {(wfData?.name as string) || 'Workflow'}
                </p>
                <p className="text-meta text-muted-foreground">
                  {String(run.total_steps)} etapas • {String(run.current_step || 0)} tokens
                  {run.started_at &&
                    ` • ${new Date(String(run.started_at)).toLocaleString('pt-BR')}`}
                </p>
              </div>
              <Badge
                variant={
                  run.status === 'completed'
                    ? 'default'
                    : run.status === 'failed'
                      ? 'destructive'
                      : 'outline'
                }
                className="text-meta"
              >
                {String(run.status)}
              </Badge>
            </div>
            {run.error && <p className="text-meta text-destructive mt-2">{String(run.error)}</p>}
            <Button
              variant="ghost"
              size="sm"
              className="mt-2 gap-2 text-meta"
              aria-expanded={executionAberta === String(run.id)}
              onClick={() =>
                setExecutionAberta((atual) =>
                  atual === String(run.id) ? null : String(run.id),
                )
              }
            >
              <History className="h-4 w-4" className="h-3.5 w-3.5" />
              {executionAberta === String(run.id) ? 'Fechar timeline' : 'Ver timeline'}
            </Button>
            {executionAberta === String(run.id) && (
              <div className="mt-3 border-t border-border pt-3">
                <WorkflowTimeTravelPanel
                  executionId={String(run.id)}
                  onForkCreated={(novoId) => setExecutionAberta(novoId)}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
