import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { Layers, Play, Pause, XCircle, CheckCircle } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import {
  listBatchJobs,
  getBatchStats,
  pauseBatchJob,
  resumeBatchJob,
  cancelBatchJob,
  type BatchJob,
} from '@/services/batchProcessorService';
import { toast } from 'sonner';

const STATUS_CONFIG: Record<string, { color: string; icon: typeof Play }> = {
  pending: { color: 'bg-muted text-muted-foreground', icon: Layers },
  running: { color: 'bg-nexus-blue/20 text-nexus-blue', icon: Play },
  paused: { color: 'bg-nexus-amber/20 text-nexus-amber', icon: Pause },
  completed: { color: 'bg-nexus-emerald/20 text-nexus-emerald', icon: CheckCircle },
  failed: { color: 'bg-destructive/20 text-destructive', icon: XCircle },
  cancelled: { color: 'bg-muted text-muted-foreground', icon: XCircle },
  partial: { color: 'bg-nexus-orange/20 text-nexus-orange', icon: CheckCircle },
};

export function BatchProcessorPanel() {
  const [jobs, setJobs] = useState<BatchJob[]>([]);
  const [stats, setStats] = useState<Awaited<ReturnType<typeof getBatchStats>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<unknown>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const [j, s] = await Promise.all([listBatchJobs(undefined, 50), getBatchStats()]);
      setJobs(j);
      setStats(s);
      setErro(null);
    } catch (e) {
      setErro(e);
      setStats(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const agir = async (
    job: BatchJob,
    acao: (id: string) => Promise<void>,
    feito: string,
    falhou: string,
  ) => {
    setOcupado(job.id);
    try {
      await acao(job.id);
      toast.success(feito, { description: job.name });
      await carregar();
    } catch (e) {
      toast.error(falhou, { description: e instanceof Error ? e.message : 'Erro desconhecido' });
    } finally {
      setOcupado(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Total Jobs', value: stats?.total_jobs ?? '—', color: 'hsl(var(--nexus-blue))' },
          { label: 'Concluídos', value: stats?.completed ?? '—', color: 'hsl(var(--nexus-emerald))' },
          {
            label: 'Itens Processados',
            value: stats?.total_items_processed.toLocaleString('pt-BR') ?? '—',
            color: 'hsl(var(--nexus-purple))',
          },
          {
            label: 'Taxa Sucesso',
            value: stats && stats.total_items_processed > 0 ? `${stats.success_rate.toFixed(1)}%` : '—',
            color: 'hsl(var(--nexus-yellow))',
          },
        ].map((s, i) => (
          <Card key={i} className="bg-card border-border">
            <CardContent className="p-3 text-center">
              <p className="text-xl font-bold" style={{ color: s.color }}>
                {s.value}
              </p>
              <p className="text-meta text-muted-foreground">{s.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {loading ? (
        <div className="text-center py-12 text-muted-foreground">Carregando batch jobs...</div>
      ) : erro ? (
        <QueryErrorState
          error={erro}
          title="Não foi possível carregar os lotes"
          onRetry={() => void carregar()}
        />
      ) : jobs.length === 0 ? (
        <Card className="bg-card border-border">
          <CardContent className="py-12 text-center text-muted-foreground">
            <Layers size={48} className="mx-auto mb-4 opacity-30" />
            <p>Nenhum batch job executado.</p>
            <p className="text-body-sm mt-1">
              Para criar um lote, adicione uma lista de itens a uma fila na aba Filas. Ele roda
              enquanto a tela que o iniciou estiver aberta.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {jobs.map((job) => {
            const cfg = STATUS_CONFIG[job.status] ?? STATUS_CONFIG.pending;
            const Icon = cfg.icon;
            return (
              <Card key={job.id} className="bg-card border-border">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Icon size={16} className="text-primary" />
                      <p className="font-medium text-body-sm">{job.name}</p>
                    </div>
                    <Badge className={cfg.color}>{job.status}</Badge>
                  </div>
                  <Progress value={job.progress_pct} className="h-2 mb-2" />
                  <div className="flex items-center justify-between text-meta text-muted-foreground">
                    <span>
                      {job.processed_items.toLocaleString()} / {job.total_items.toLocaleString()}{' '}
                      itens ({job.progress_pct}%)
                    </span>
                    <span>
                      ✅ {job.successful_items} • ❌ {job.failed_items}
                      {job.duration_ms && ` • ${(job.duration_ms / 1000).toFixed(1)}s`}
                    </span>
                  </div>
                  {(job.status === 'running' || job.status === 'paused') && (
                    <div className="mt-3 flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={ocupado === job.id}
                        onClick={() =>
                          void (job.status === 'paused'
                            ? agir(job, resumeBatchJob, 'Lote retomado', 'Falha ao retomar o lote')
                            : agir(job, pauseBatchJob, 'Lote pausado', 'Falha ao pausar o lote'))
                        }
                      >
                        {job.status === 'paused' ? 'Retomar' : 'Pausar'}
                      </Button>
                      <ConfirmDialog
                        trigger={
                          <Button size="sm" variant="outline" disabled={ocupado === job.id}>
                            Cancelar lote
                          </Button>
                        }
                        title={`Cancelar o lote “${job.name}”?`}
                        description="Os itens que ainda não foram processados ficam de fora. O que já foi feito permanece."
                        confirmLabel="Cancelar lote"
                        cancelLabel="Voltar"
                        onConfirm={() =>
                          void agir(
                            job,
                            cancelBatchJob,
                            'Lote cancelado',
                            'Falha ao cancelar o lote',
                          )
                        }
                      />
                    </div>
                  )}
                  {job.errors.length > 0 && (
                    <p className="text-meta text-destructive mt-2">
                      {job.errors.length} erros registrados
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
