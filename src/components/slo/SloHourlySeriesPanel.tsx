/**
 * SloHourlySeriesPanel — série horária de SLO (`slo_metrics_hourly`), view
 * declarada no schema e que nenhuma página lia (medido em 17/12/2026).
 *
 * O painel de SLO mostrava o número da janela inteira. Aqui aparece **quando**
 * ele caiu: p95 por hora, taxa de sucesso e a pior hora da janela, que é por
 * onde se começa a investigar.
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Clock, Loader2, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { EstadoObjetoBanco } from '@/components/shared/EstadoObjetoBanco';
import { lerSerieHoraria, piorHoraPorP95, totaisDaJanela } from '@/services/sloHourlyService';
import { formatNumber, formatPercent } from '@/lib/format';

const JANELAS = [
  { valor: '24', rotulo: 'últimas 24 h' },
  { valor: '72', rotulo: 'últimos 3 dias' },
  { valor: '168', rotulo: 'últimos 7 dias' },
] as const;

function hora(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function pct(v: number | null): string {
  return v === null ? '—' : `${formatPercent(v * 100, 1, 'cem')}%`;
}

export function SloHourlySeriesPanel() {
  const [janela, setJanela] = useState<string>('24');

  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ['slo-hourly', janela],
    queryFn: () => lerSerieHoraria(Number(janela)),
    retry: false,
  });

  const linhas = data?.linhas ?? [];
  const temDado = data?.disponibilidade === 'ok' && linhas.length > 0;
  const pior = piorHoraPorP95(linhas);
  const totais = totaisDaJanela(linhas);

  return (
    <div className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
          <Clock className="h-4 w-4 text-nexus-blue" /> Série horária
          {temDado && (
            <Badge variant="outline" className="text-meta">
              {linhas.length} hora{linhas.length === 1 ? '' : 's'}
            </Badge>
          )}
        </h3>
        <div className="flex items-center gap-3">
          <Select value={janela} onValueChange={setJanela}>
            <SelectTrigger className="h-8 w-[160px] text-meta" aria-label="Janela da série">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {JANELAS.map((j) => (
                <SelectItem key={j.valor} value={j.valor}>
                  {j.rotulo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            aria-label="Recarregar série horária"
          >
            {isFetching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>

      <EstadoObjetoBanco
        objeto={data?.objeto ?? 'slo_metrics_hourly'}
        carregando={isLoading}
        erro={error}
        disponibilidade={data?.disponibilidade}
        vazio={data?.disponibilidade === 'ok' && linhas.length === 0}
        acao="ler a série horária"
        textoVazio="Nenhuma hora com tráfego na janela escolhida."
      />

      {temDado && (
        <>
          <div className="flex flex-wrap gap-4 mb-3 text-meta text-muted-foreground">
            <span>{totais.traces} traces</span>
            <span>{totais.erros} erro(s)</span>
            <span>sucesso {pct(totais.taxaSucesso)}</span>
            <span>{totais.tokens} tokens</span>
            <span>US$ {formatNumber(totais.custoUsd, 4)}</span>
            {pior && (
              <span className="text-foreground">
                pior hora: {hora(pior.bucket_hour)} · p95 {pior.p95_latency_ms} ms
              </span>
            )}
          </div>

          <ul className="divide-y divide-border">
            {linhas.map((l) => (
              <li
                key={`${l.bucket_hour}:${l.agent_id ?? 'todos'}`}
                className="flex flex-wrap items-center justify-between gap-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-body-sm font-medium text-foreground">{hora(l.bucket_hour)}</p>
                  <p className="text-meta text-muted-foreground">
                    p50 {l.p50_latency_ms ?? '—'} ms · p95 {l.p95_latency_ms ?? '—'} ms · p99{' '}
                    {l.p99_latency_ms ?? '—'} ms · {l.total_traces ?? 0} traces ·{' '}
                    {l.error_count ?? 0} erro(s)
                  </p>
                </div>
                <Badge
                  variant={(l.success_rate ?? 1) < 0.99 ? 'destructive' : 'outline'}
                  className="text-meta shrink-0"
                >
                  {pct(l.success_rate)}
                </Badge>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
