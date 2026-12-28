import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ListOrdered, Loader2, Play } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import {
  createQueue,
  enqueue,
  listQueues,
  runQueueWorker,
  QUEUE_PRESETS,
  type QueueDefinition,
} from '@/services/queueManagerService';
import { processBatch } from '@/services/batchProcessorService';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { toast } from 'sonner';

const STRATEGY_LABELS: Record<string, string> = {
  fifo: 'FIFO',
  lifo: 'LIFO',
  priority: 'Prioridade',
};

export function QueueMonitorPanel() {
  const [queues, setQueues] = useState<QueueDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<unknown>(null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [creatingKey, setCreatingKey] = useState<string | null>(null);
  const [enqueueId, setEnqueueId] = useState<string | null>(null);
  const [payload, setPayload] = useState('{}');
  const [enqueuing, setEnqueuing] = useState(false);

  const loadQueues = useCallback(async () => {
    try {
      const data = await listQueues();
      setQueues(data);
      setErro(null);
    } catch (e) {
      setErro(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadQueues();
  }, [loadQueues]);

  const handleCreate = async (key: string) => {
    setCreatingKey(key);
    try {
      await createQueue(QUEUE_PRESETS[key]);
      toast.success(`Fila "${QUEUE_PRESETS[key].name}" criada`);
      await loadQueues();
    } catch (e) {
      toast.error('Falha ao criar a fila', {
        description: e instanceof Error ? e.message : 'Erro desconhecido',
      });
    } finally {
      setCreatingKey(null);
    }
  };

  const handleEnqueue = async (q: QueueDefinition) => {
    let dados: unknown;
    try {
      dados = JSON.parse(payload);
    } catch {
      dados = null;
    }
    const itens = Array.isArray(dados) ? dados : [dados];
    if (
      itens.length === 0 ||
      itens.some((d) => typeof d !== 'object' || d === null || Array.isArray(d))
    ) {
      toast.error(
        'Os dados precisam ser um objeto JSON, como {"pedido": 123}, ou uma lista de objetos',
      );
      return;
    }
    setEnqueuing(true);
    try {
      if (Array.isArray(dados)) {
        // Um por vez: `enqueue` lê e regrava o tamanho da fila.
        const { job } = await processBatch(
          itens as Record<string, unknown>[],
          (item) => enqueue({ queue_id: q.id, payload: item }),
          { name: `Fila ${q.name}: ${itens.length} itens`, concurrency: 1 },
        );
        const resumo = `${job.successful_items} de ${job.total_items} itens adicionados a "${q.name}"`;
        if (job.successful_items === job.total_items) toast.success(resumo);
        else toast.error(resumo, { description: 'Veja os erros na aba Batch.' });
      } else {
        await enqueue({ queue_id: q.id, payload: dados as Record<string, unknown> });
        toast.success(`Item adicionado a "${q.name}"`);
      }
      setEnqueueId(null);
      setPayload('{}');
      await loadQueues();
    } catch (e) {
      toast.error('Falha ao adicionar o item', {
        description: e instanceof Error ? e.message : 'Erro desconhecido',
      });
    } finally {
      setEnqueuing(false);
    }
  };

  const handleRunWorker = async (q: QueueDefinition) => {
    setRunningId(q.id);
    try {
      const result = await runQueueWorker({ queue_id: q.id, batch_size: 10 });
      const summary = result.results?.[0];
      toast.success('Worker executado', {
        description: summary
          ? `${q.name}: ${summary.items_processed} processados (${summary.successes} ok, ${summary.failures} falhas)`
          : `${q.name} drenada`,
      });
      await loadQueues();
    } catch (e) {
      toast.error('Falha ao executar worker', {
        description: e instanceof Error ? e.message : 'Erro desconhecido',
      });
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="bg-card border-border">
        <CardContent className="p-4">
          <p className="text-body-sm text-muted-foreground mb-3">Criar fila a partir de um modelo</p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {Object.entries(QUEUE_PRESETS).map(([key, preset]) => (
              <button
                type="button"
                key={key}
                disabled={creatingKey !== null}
                onClick={() => void handleCreate(key)}
                aria-label={`Criar fila ${preset.name}`}
                className="p-3 rounded-lg bg-background border border-border hover:border-destructive/50 cursor-pointer text-left disabled:opacity-60"
              >
                <p className="font-medium text-body-sm">{preset.name}</p>
                <p className="text-meta text-muted-foreground mt-1">{preset.description}</p>
                <div className="flex gap-1 mt-2">
                  <Badge variant="outline" className="text-meta border-border">
                    {STRATEGY_LABELS[preset.strategy ?? 'fifo']}
                  </Badge>
                  <Badge variant="outline" className="text-meta border-border">
                    {preset.max_concurrency} threads
                  </Badge>
                </div>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <div className="text-center py-12 text-muted-foreground">Carregando filas...</div>
      ) : erro ? (
        <QueryErrorState
          error={erro}
          title="Não foi possível carregar as filas"
          onRetry={() => void loadQueues()}
        />
      ) : queues.length === 0 ? (
        <Card className="bg-card border-border">
          <CardContent className="py-12 text-center text-muted-foreground">
            <ListOrdered size={48} className="mx-auto mb-4 opacity-30" />
            <p>Nenhuma fila criada.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {queues.map((q) => (
            <Card key={q.id} className="bg-card border-border">
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <ListOrdered size={16} className="text-destructive" />
                    <p className="font-medium">{q.name}</p>
                    <Badge variant="outline" className="text-meta border-border">
                      {STRATEGY_LABELS[q.strategy]}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      className={
                        q.is_paused
                          ? 'bg-nexus-amber/20 text-nexus-amber'
                          : 'bg-nexus-emerald/20 text-nexus-emerald'
                      }
                    >
                      {q.is_paused ? 'Pausada' : 'Ativa'}
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-meta border-border"
                      disabled={q.is_paused}
                      onClick={() => setEnqueueId(enqueueId === q.id ? null : q.id)}
                    >
                      Adicionar item
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-meta gap-1.5 border-border hover:bg-accent hover:border-destructive"
                      disabled={runningId === q.id || q.is_paused || q.current_size === 0}
                      onClick={() => handleRunWorker(q)}
                    >
                      {runningId === q.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Play className="h-3 w-3" />
                      )}
                      Run Worker
                    </Button>
                  </div>
                </div>
                {enqueueId === q.id && (
                  <div className="flex items-end gap-2 mb-3">
                    <Textarea
                      value={payload}
                      onChange={(e) => setPayload(e.target.value)}
                      rows={2}
                      aria-label={`Dados do item para ${q.name}, em JSON`}
                      className="font-mono text-meta"
                    />
                    <Button size="sm" disabled={enqueuing} onClick={() => void handleEnqueue(q)}>
                      Enfileirar
                    </Button>
                  </div>
                )}
                <div className="grid grid-cols-4 gap-4 text-center text-meta">
                  <div>
                    <p className="text-title-sm font-bold text-primary">{q.current_size}</p>
                    <p className="text-muted-foreground">Na fila</p>
                  </div>
                  <div>
                    <p className="text-title-sm font-bold text-nexus-emerald">
                      {q.processed_count}
                    </p>
                    <p className="text-muted-foreground">Processados</p>
                  </div>
                  <div>
                    <p className="text-title-sm font-bold text-destructive">{q.failed_count}</p>
                    <p className="text-muted-foreground">Falhas</p>
                  </div>
                  <div>
                    <p className="text-title-sm font-bold text-nexus-purple">
                      {q.avg_processing_ms}ms
                    </p>
                    <p className="text-muted-foreground">Avg Time</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
