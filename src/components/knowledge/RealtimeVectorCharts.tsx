import { useQuery } from '@tanstack/react-query';
import { Activity, RefreshCw, Target, TriangleAlert } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import {
  getChunkEmbeddingStats,
  getIngestionThroughput,
  getKBHealthStats,
  type IngestionThroughputPoint,
} from '@/services/knowledgeService';
import { cn } from '@/lib/utils';

const BAR_MAX_PX = 96;

/**
 * Metricas reais do pipeline vetorial: cobertura de embedding, saude da base e
 * volume de ingestao por dia. Substitui o grafico de latencia ficticiamente
 * "ao vivo" que existia aqui antes.
 */
export function RealtimeVectorCharts({ className }: { className?: string }) {
  const {
    data: chunkStats,
    isFetching: fetchingChunks,
    isError: chunksError,
  } = useQuery({
    queryKey: ['chunk_embedding_stats'],
    queryFn: getChunkEmbeddingStats,
    refetchInterval: 60_000,
  });

  const { data: health, isError: healthError } = useQuery({
    queryKey: ['kb_health_stats'],
    queryFn: getKBHealthStats,
    refetchInterval: 60_000,
  });

  const {
    data: throughput,
    refetch: refetchThroughput,
    isFetching,
    isError: throughputError,
  } = useQuery({
    queryKey: ['ingestion_throughput'],
    queryFn: () => getIngestionThroughput(14),
    refetchInterval: 60_000,
  });

  const done = chunkStats?.done ?? 0;
  const pending = chunkStats?.pending ?? 0;
  const failed = chunkStats?.failed ?? 0;
  const total = done + pending + failed;
  const coverage = total > 0 ? Math.round((done / total) * 100) : 0;
  const maxDay = Math.max(1, ...(throughput ?? []).map((p) => p.total));

  return (
    <Card className={cn('p-5 bg-card/30 border-border/40 space-y-6 overflow-hidden', className)}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4" className="h-4 w-4 text-primary" />
          <h3 className="text-title-sm font-bold text-foreground">Estado do indice vetorial</h3>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="gap-2 text-meta"
          onClick={() => void refetchThroughput()}
          disabled={isFetching}
        >
          <RefreshCw className="h-4 w-4" className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
          Atualizar
        </Button>
      </div>

      {(chunksError || healthError || throughputError) && (
        <p className="text-meta text-destructive" role="status">
          Nao foi possivel ler parte das metricas do indice vetorial. Os numeros abaixo podem estar
          incompletos.
        </p>
      )}

      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          <span className="text-meta uppercase tracking-widest text-muted-foreground">
            Cobertura de embedding
          </span>
          <span className="text-title-sm font-bold text-foreground tabular-nums">
            {fetchingChunks && total === 0 ? '-' : `${coverage}%`}
          </span>
        </div>
        <Progress className="h-4 w-4" value={coverage} className="h-2" />
        <div className="grid grid-cols-3 gap-2 pt-1 text-center">
          <div>
            <p className="text-body-sm font-bold text-nexus-emerald tabular-nums">
              {done.toLocaleString('pt-BR')}
            </p>
            <p className="text-meta text-muted-foreground">prontos</p>
          </div>
          <div>
            <p className="text-body-sm font-bold text-nexus-amber tabular-nums">
              {pending.toLocaleString('pt-BR')}
            </p>
            <p className="text-meta text-muted-foreground">na fila</p>
          </div>
          <div>
            <p className="text-body-sm font-bold text-destructive tabular-nums">
              {failed.toLocaleString('pt-BR')}
            </p>
            <p className="text-meta text-muted-foreground">com erro</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Metric className="h-4 w-4" label="Documentos" value={health?.docCount} icon={Target} />
        <Metric className="h-4 w-4" label="Chunks" value={health?.chunkCount} icon={Activity} />
        <Metric className="h-4 w-4" label="Colecoes" value={health?.collCount} icon={TriangleAlert} />
      </div>

      <div className="space-y-2">
        <p className="text-meta uppercase tracking-widest text-muted-foreground">
          Ingestoes por dia (14d)
        </p>
        {throughput && throughput.length > 0 ? (
          <div
            className="flex items-end gap-1 h-28"
            role="img"
            aria-label="Ingestoes por dia nos ultimos 14 dias"
          >
            {throughput.map((p) => (
              <DayBar className="h-4 w-4" key={p.day} point={p} max={maxDay} />
            ))}
          </div>
        ) : (
          <p className="text-meta text-muted-foreground py-6 text-center">
            Nenhuma ingestao no periodo.
          </p>
        )}
      </div>
    </Card>
  );
}

function DayBar({ point, max }: { point: IngestionThroughputPoint; max: number }) {
  const totalPx = Math.round((point.total / max) * BAR_MAX_PX);
  const errorPx = point.total > 0 ? Math.round((point.error / point.total) * totalPx) : 0;
  const readyPx = Math.max(0, totalPx - errorPx);
  return (
    <div
      className="flex-1 flex flex-col justify-end gap-0.5"
      title={`${point.day}: ${point.ready} prontas, ${point.error} com erro, ${point.total} no total`}
    >
      <div
        className="bg-destructive/70 rounded-t-sm"
        style={{ height: `${errorPx}px` }}
        aria-hidden
      />
      <div
        className="bg-nexus-emerald/70 rounded-sm"
        style={{ height: `${readyPx}px` }}
        aria-hidden
      />
      {point.total === 0 && <div className="h-px bg-border" aria-hidden />}
    </div>
  );
}

function Metric({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number | undefined;
  icon: typeof Target;
}) {
  return (
    <div className="rounded-xl border border-border/40 bg-background/40 p-3">
      <Icon className="h-4 w-4" className="h-3.5 w-3.5 text-muted-foreground mb-2" />
      <p className="text-body-sm font-bold text-foreground tabular-nums">
        {value === undefined ? '-' : value.toLocaleString('pt-BR')}
      </p>
      <p className="text-meta text-muted-foreground">{label}</p>
    </div>
  );
}
