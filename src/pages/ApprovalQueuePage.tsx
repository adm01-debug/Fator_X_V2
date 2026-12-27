import { useState } from 'react';
import { PageHeader } from '@/components/shared/PageHeader';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { CheckCircle, XCircle, Clock, Loader2 } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  listPendingApprovals,
  approveWorkflowRun,
  rejectWorkflowRun,
} from '@/services/approvalService';

import { toast } from 'sonner';
import { handleKeyboardClick } from '@/lib/a11y';

function espera(inicio?: string | null): string {
  if (!inicio) return 'Aguardando aprovação';
  const horas = Math.floor((Date.now() - new Date(inicio).getTime()) / 3_600_000);
  if (!Number.isFinite(horas) || horas < 0) return 'Aguardando aprovação';
  if (horas < 1) return 'há menos de 1 h';
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  return `há ${dias} ${dias === 1 ? 'dia' : 'dias'}`;
}
export default function ApprovalQueuePage() {
  const queryClient = useQueryClient();
  const [selectedRun, setSelectedRun] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [processing, setProcessing] = useState(false);

  // Load pending approval runs
  const {
    data: pendingRuns = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['hitl_pending'],
    queryFn: listPendingApprovals,
    refetchInterval: 10000,
  });

  const handleApprove = async (runId: string) => {
    setProcessing(true);
    try {
      const run = pendingRuns.find((r) => r.id === runId);
      const data = await approveWorkflowRun(runId, String(run?.workflow_id), feedback);
      toast.success(`Workflow aprovado e retomado! Status: ${data.status}`);
      setSelectedRun(null);
      setFeedback('');
      queryClient.invalidateQueries({ queryKey: ['hitl_pending'] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro inesperado');
    } finally {
      setProcessing(false);
    }
  };

  const handleReject = async (runId: string) => {
    setProcessing(true);
    try {
      await rejectWorkflowRun(runId, feedback);
      toast.success('Workflow rejeitado');
      setSelectedRun(null);
      setFeedback('');
      queryClient.invalidateQueries({ queryKey: ['hitl_pending'] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro inesperado');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Aprovações Pendentes"
        description="Human-in-the-Loop: workflows aguardando revisão humana"
      />

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : isError ? (
        <QueryErrorState
          error={error}
          onRetry={() => refetch()}
          title="Não foi possível carregar as aprovações pendentes"
        />
      {isLoading ? (
            <div className="space-y-3" aria-busy="true">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-14 rounded-lg bg-card/50 border border-border/20 skeleton-shimmer"
                />
              ))}
            </div>
      ) : ) : pendingRuns.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <CheckCircle className="h-12 w-12 text-nexus-emerald mb-4" />
          <h2 className="text-title-sm font-semibold text-foreground mb-1">
            Nenhuma aprovação pendente
          </h2>
          <p className="text-body-sm text-muted-foreground">
            Workflows com gates HITL aparecerão aqui quando precisarem de aprovação humana.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {pendingRuns.map((run) => {
            const output = run.output as {
              pending_approval?: { label?: string; context?: unknown };
            } | null;
            const pending = output?.pending_approval;
            const isSelected = selectedRun === run.id;
            const workflows = run.workflows as { name?: string } | null;
            return (
              <div key={run.id} className="${isSelected ? 'border-primary/30' : ''} p-5">
                <div
                  role="button"
                  tabIndex={0}
                  onKeyDown={handleKeyboardClick}
                  className="flex items-start justify-between cursor-pointer"
                  onClick={() => setSelectedRun(isSelected ? null : run.id)}
                >
                  <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <Clock className="h-4 w-4 text-nexus-amber" />
                      <p className="text-body-sm font-semibold text-foreground">
                        {workflows?.name || 'Workflow'}
                      </p>
                      <Badge
                        variant="outline"
                        className="border-nexus-amber/30 text-meta text-nexus-amber"
                      >
                        {espera(run.started_at)}
                      </Badge>
                    </div>
                    <p className="text-meta text-muted-foreground">
                      Etapa {String(run.current_step)}/{String(run.total_steps)} · Etapa:{' '}
                      {String(pending?.label ?? 'aprovação humana')}
                    </p>
                    {pending?.context ? (
                      <p className="mt-1 max-w-xl text-meta text-foreground/80">
                        {String(pending.context)}
                      </p>
                    ) : null}
                  </div>
                  <span className="shrink-0 whitespace-nowrap text-meta text-muted-foreground">
                    {run.started_at ? new Date(run.started_at).toLocaleString('pt-BR') : ''}
                  </span>
                </div>
                {/* E085: decidir sem precisar abrir o cartão; o detalhe só acrescenta o feedback. */}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="gradient"
                    onClick={() => handleApprove(String(run.id))}
                    disabled={processing}
                    className="gap-1.5 text-meta"
                  >
                    {processing ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <CheckCircle className="h-3 w-3" />
                    )}
                    Aprovar
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => handleReject(String(run.id))}
                    disabled={processing}
                    className="gap-1.5 text-meta"
                  >
                    {processing ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <XCircle className="h-3 w-3" />
                    )}
                    Rejeitar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setSelectedRun(isSelected ? null : run.id)}
                    aria-expanded={isSelected}
                    className="gap-1.5 text-meta text-muted-foreground"
                  >
                    {isSelected ? 'Ocultar detalhes' : 'Detalhes e feedback'}
                  </Button>
                </div>
                {isSelected && (
                  <div className="mt-4 space-y-3 border-t border-border/30 pt-4">
                    <Textarea
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                      placeholder="Feedback ou modificações (opcional) — enviado junto com a decisão"
                      className="min-h-[60px] bg-secondary/50 text-meta"
                    />
                  </div>
                )}{' '}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
