import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RotateCcw,
  Flame,
  Activity,
  Clock,
  Download,
  FileText,
  FileSpreadsheet,
} from 'lucide-react';
import { logger } from '@/lib/logger';
import { Slider } from '@/components/ui/slider';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  useAgentSLOTargets,
  DEFAULT_SLO_TARGETS,
  type SLOTargetsConfig,
} from '@/hooks/useAgentSLOTargets';
import { sloHealth } from './agentMetricsHelpers';
import {
  buildViolationBuckets,
  computeBudgetBurn,
  computeSLO,
  filterTracesByWindow,
  formatNumber,
  type DailyPoint,
} from './agentMetricsHelpers';
import type { AgentTrace } from '@/services/agentsService';
import { SLOViolationTimeline, type ViolationKind } from './SLOViolationTimeline';
import { ViolationDrillDownDialog } from './ViolationDrillDownDialog';
import type { ViolationDay } from './agentMetricsHelpers';
import { generateSLOReportPdf } from './sloReportPdf';
import { buildTimelineCsv, downloadCsv } from './sloTimelineCsv';
import { toast } from 'sonner';

type EvalWindowKey = '1h' | '6h' | '24h' | '7d' | '14d' | '30d';

const EVAL_WINDOWS: Array<{ key: EvalWindowKey; label: string; ms: number; buckets: number }> = [
  { key: '1h', label: '1h', ms: 60 * 60 * 1000, buckets: 12 },
  { key: '6h', label: '6h', ms: 6 * 60 * 60 * 1000, buckets: 12 },
  { key: '24h', label: '24h', ms: 24 * 60 * 60 * 1000, buckets: 12 },
  { key: '7d', label: '7d', ms: 7 * 24 * 60 * 60 * 1000, buckets: 14 },
  { key: '14d', label: '14d', ms: 14 * 24 * 60 * 60 * 1000, buckets: 14 },
  { key: '30d', label: '30d', ms: 30 * 24 * 60 * 60 * 1000, buckets: 15 },
];

interface Props {
  agentId: string;
  agentName?: string;
  traces: AgentTrace[];
  daily: DailyPoint[];
  onDayClick?: (day: DailyPoint) => void;
  /** When true, renders skeletons in place of the timeline strip. */
  loading?: boolean;
}

type Status = 'healthy' | 'warning' | 'critical';

const STATUS = {
  healthy: {
    color: 'text-nexus-emerald',
    bg: 'bg-nexus-emerald/10',
    border: 'border-nexus-emerald/30',
    Icon: CheckCircle2,
    label: 'Saudável',
  },
  warning: {
    color: 'text-nexus-amber',
    bg: 'bg-nexus-amber/10',
    border: 'border-nexus-amber/30',
    Icon: AlertTriangle,
    label: 'Atenção',
  },
  critical: {
    color: 'text-destructive',
    bg: 'bg-destructive/10',
    border: 'border-destructive/30',
    Icon: XCircle,
    label: 'Crítico',
  },
} as const;

/** Janela sem trace: nem saudável nem crítico, só não há o que medir. */
const SEM_MEDICAO = {
  color: 'text-muted-foreground',
  bg: 'bg-secondary/20',
  border: 'border-border',
  Icon: Activity,
  label: 'Sem medição',
} as const;

function latencyStatus(value: number, target: number): Status {
  if (value === 0) return 'healthy';
  return sloHealth({ label: 'latencia', value, target, unit: 'ms', inverted: true });
}

function availabilityStatus(value: number, target: number): Status {
  return sloHealth({ label: 'disponibilidade', value, target, unit: '%' });
}

export function InteractiveSLOPanel({
  agentId,
  agentName,
  traces,
  daily,
  onDayClick,
  loading = false,
}: Props) {
  const { targets, setTargets, reset } = useAgentSLOTargets(agentId);

  const [windowKey, setWindowKey] = useState<EvalWindowKey>('14d');
  const activeWindow = EVAL_WINDOWS.find((w) => w.key === windowKey) ?? EVAL_WINDOWS[4];
  const bucketMs = activeWindow.ms / activeWindow.buckets;

  const [drillBucket, setDrillBucket] = useState<ViolationDay | null>(null);
  const [drillKind, setDrillKind] = useState<ViolationKind>('p95');

  const handleViolationClick = (bucket: ViolationDay, kind: ViolationKind) => {
    setDrillBucket(bucket);
    setDrillKind(kind);
  };

  // Filter traces by selected evaluation window and recompute SLO from that subset.
  const windowedTraces = useMemo(
    () => filterTracesByWindow(traces, activeWindow.ms),
    [traces, activeWindow.ms],
  );
  const windowedSlo = useMemo(() => computeSLO(windowedTraces), [windowedTraces]);

  const timeline = useMemo(
    () =>
      buildViolationBuckets(
        windowedTraces,
        { p95: targets.p95, p99: targets.p99 },
        activeWindow.ms,
        activeWindow.buckets,
      ),
    [windowedTraces, targets.p95, targets.p99, activeWindow.ms, activeWindow.buckets],
  );

  // Use windowed SLO for cards/burn so everything reflects the same window.
  const effectiveSlo = windowedSlo;
  const semDados = windowedTraces.length === 0;
  const burn = useMemo(
    () => computeBudgetBurn(effectiveSlo, targets.errorBudget, activeWindow.ms),
    [effectiveSlo, targets.errorBudget, activeWindow.ms],
  );

  const cards: Array<{
    key: keyof SLOTargetsConfig;
    label: string;
    value: number;
    unit: string;
    min: number;
    max: number;
    step: number;
    status: Status;
    valueFmt: (v: number) => string;
    targetFmt: (v: number) => string;
  }> = [
    {
      key: 'p50',
      label: 'Latência p50',
      value: effectiveSlo.p50,
      unit: 'ms',
      min: 100,
      max: 3000,
      step: 50,
      status: latencyStatus(effectiveSlo.p50, targets.p50),
      valueFmt: (v) => `${formatNumber(Math.round(v))}ms`,
      targetFmt: (v) => `${formatNumber(v)}ms`,
    },
    {
      key: 'p95',
      label: 'Latência p95',
      value: effectiveSlo.p95,
      unit: 'ms',
      min: 500,
      max: 5000,
      step: 100,
      status: latencyStatus(effectiveSlo.p95, targets.p95),
      valueFmt: (v) => `${formatNumber(Math.round(v))}ms`,
      targetFmt: (v) => `${formatNumber(v)}ms`,
    },
    {
      key: 'p99',
      label: 'Latência p99',
      value: effectiveSlo.p99,
      unit: 'ms',
      min: 1000,
      max: 10000,
      step: 100,
      status: latencyStatus(effectiveSlo.p99, targets.p99),
      valueFmt: (v) => `${formatNumber(Math.round(v))}ms`,
      targetFmt: (v) => `${formatNumber(v)}ms`,
    },
    {
      key: 'availability',
      label: 'Disponibilidade',
      value: effectiveSlo.successRate,
      unit: '%',
      min: 95,
      max: 100,
      step: 0.1,
      status: availabilityStatus(effectiveSlo.successRate, targets.availability),
      valueFmt: (v) => `${v.toFixed(2)}%`,
      targetFmt: (v) => `${v.toFixed(1)}%`,
    },
  ];

  const burnStyle = semDados ? SEM_MEDICAO : STATUS[burn.status];

  const safeAgentSlug = (agentName || 'agente')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const handleExportPdf = () => {
    if (semDados) {
      toast.warning('Nada a exportar', {
        description: `Sem traces na janela de ${activeWindow.label}.`,
      });
      return;
    }
    try {
      const doc = generateSLOReportPdf({
        agentName: agentName || 'Agente',
        windowLabel: activeWindow.label,
        windowTraces: windowedTraces.length,
        generatedAt: new Date(),
        slo: effectiveSlo,
        targets,
        burn,
        timeline,
        daily,
      });
      const stamp = new Date().toISOString().slice(0, 10);
      doc.save(`relatorio-slo-${safeAgentSlug}-${activeWindow.label}-${stamp}.pdf`);
      toast.success('Relatório SLO exportado', {
        description: `Janela ${activeWindow.label} · ${windowedTraces.length} traces`,
      });
    } catch (e) {
      logger.error('Erro ao gerar relatório SLO (PDF) no InteractiveSLOPanel', e);
      toast.error('Falha ao gerar o relatório PDF');
    }
  };

  const handleExportCsv = () => {
    try {
      if (timeline.length === 0) {
        toast.warning('Nada a exportar', { description: 'Sem buckets na janela atual.' });
        return;
      }
      const csv = buildTimelineCsv(timeline, bucketMs, {
        agentName: agentName || 'Agente',
        windowLabel: activeWindow.label,
        generatedAt: new Date(),
      });
      const stamp = new Date().toISOString().slice(0, 10);
      downloadCsv(`timeline-slo-${safeAgentSlug}-${activeWindow.label}-${stamp}.csv`, csv);
      toast.success('Timeline exportada em CSV', {
        description: `${timeline.length} buckets · janela ${activeWindow.label}`,
      });
    } catch (e) {
      logger.error('Erro ao gerar CSV da timeline no InteractiveSLOPanel', e);
      toast.error('Falha ao gerar o CSV');
    }
  };

  return (
    <div
      className="bg-card border border-border rounded-2xl shadow-nexus-sm overflow-hidden"
      role="region"
      aria-label="Painel SLO interativo"
    >
      <div className="flex items-center justify-between gap-3 p-6 border-b border-border/50 flex-wrap bg-secondary/10">
        <div>
          <h3 className="text-body-sm font-bold text-foreground">Painel Operacional SLO</h3>
          <p className="text-meta text-muted-foreground">
            Gestão dinâmica de service levels · janela:{' '}
            <span className="font-mono text-foreground font-semibold">{activeWindow.label}</span>
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div
            role="tablist"
            aria-label="Janela de avaliação"
            className="inline-flex items-center gap-0.5 rounded-md border border-border bg-secondary/40 p-0.5"
          >
            <Clock className="h-3 w-3 text-muted-foreground ml-1.5 mr-0.5" aria-hidden />
            {EVAL_WINDOWS.map((w) => {
              const active = w.key === windowKey;
              return (
                <button
                  key={w.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setWindowKey(w.key)}
                  className={`px-2 h-6 text-meta font-mono rounded transition-colors ${
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground hover:bg-secondary'
                  }`}
                >
                  {w.label}
                </button>
              );
            })}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-meta h-7"
                aria-label="Exportar timeline e classificações de violação"
              >
                <Download className="h-3 w-3" /> Exportar
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="text-meta uppercase tracking-wide text-muted-foreground">
                Janela {activeWindow.label} · {timeline.length} bucket
                {timeline.length !== 1 ? 's' : ''}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={handleExportCsv}
                className="gap-2 text-meta cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-nexus-emerald" />
                <div className="flex flex-col">
                  <span>Baixar CSV</span>
                  <span className="text-meta text-muted-foreground">Buckets e classificações</span>
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={handleExportPdf}
                className="gap-2 text-meta cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5 text-primary" />
                <div className="flex flex-col">
                  <span>Baixar PDF</span>
                  <span className="text-meta text-muted-foreground">Relatório completo SLO</span>
                </div>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="ghost" size="sm" className="gap-1.5 text-meta h-7" onClick={reset}>
            <RotateCcw className="h-3 w-3" /> Resetar metas
          </Button>
        </div>
      </div>

      <div className="p-6 space-y-6">
        {/* Cards de meta */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {cards.map((c) => {
            // Latência 0 = nenhum trace da janela informou o tempo.
            const semValor = semDados || (c.unit === 'ms' && c.value === 0);
            const style = semValor ? SEM_MEDICAO : STATUS[c.status];
            return (
              <div key={c.key} className={`rounded-lg border ${style.border} ${style.bg} p-3`}>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-meta font-medium text-foreground">{c.label}</p>
                  <div className={`flex items-center gap-1 text-meta font-semibold ${style.color}`}>
                    <style.Icon className="h-3 w-3" />
                    {style.label}
                  </div>
                </div>
                <div className="flex items-baseline gap-1.5 mb-2">
                  <span className="text-xl font-heading font-extrabold text-foreground tabular-nums">
                    {semValor ? '—' : c.valueFmt(c.value)}
                  </span>
                  <span className="text-meta text-muted-foreground ml-auto font-mono">
                    alvo: {c.targetFmt(targets[c.key])}
                  </span>
                </div>
                <Slider
                  value={[targets[c.key]]}
                  min={c.min}
                  max={c.max}
                  step={c.step}
                  onValueChange={(v) => setTargets({ [c.key]: v[0] } as Partial<SLOTargetsConfig>)}
                  aria-label={`Meta ${c.label}`}
                />
                <div className="flex justify-between text-meta text-muted-foreground mt-1 font-mono">
                  <span>{c.targetFmt(c.min)}</span>
                  <span>{c.targetFmt(c.max)}</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Error budget burn */}
        <div
          className={`rounded-xl border ${burnStyle.border} ${burnStyle.bg} p-4 shadow-nexus-sm relative overflow-hidden`}
        >
          <div className="absolute top-0 right-0 w-24 h-24 bg-current opacity-[0.03] rounded-full -translate-y-1/2 translate-x-1/2" />
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <Flame className={`h-3.5 w-3.5 ${burnStyle.color}`} />
              <p className="text-meta font-medium text-foreground">Error budget burn</p>
            </div>
            <div className={`flex items-center gap-1 text-meta font-semibold ${burnStyle.color}`}>
              <burnStyle.Icon className="h-3 w-3" />
              {burnStyle.label}
            </div>
          </div>
          <div className="flex items-baseline gap-2 mb-2">
            <span className="text-xl font-heading font-extrabold text-foreground tabular-nums">
              {semDados ? '—' : `${burn.consumedPct.toFixed(0)}%`}
            </span>
            <span className="text-meta text-muted-foreground">do budget do mês, mantido o ritmo da janela</span>
            <span className="text-meta text-muted-foreground ml-auto font-mono">
              {semDados ? '—' : `${effectiveSlo.errorRate.toFixed(2)}%`} / {targets.errorBudget.toFixed(1)}%
            </span>
          </div>
          <div className="h-2 bg-secondary/60 rounded-full overflow-hidden mb-3">
            <div
              className={`h-full transition-all ${burn.status === 'critical' ? 'bg-destructive' : burn.status === 'warning' ? 'bg-nexus-amber' : 'bg-nexus-emerald'}`}
              style={{ width: `${Math.min(100, burn.consumedPct)}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-meta text-muted-foreground mb-2">
            <span>
              {semDados
                ? 'Sem dados suficientes para previsão'
                : burn.daysToExhaustion === null
                  ? 'Neste ritmo o budget não se esgota no mês'
                  : burn.daysToExhaustion <= 0
                    ? 'Budget já esgotado neste período'
                    : burn.daysToExhaustion < 1
                      ? 'Em ritmo de exaustão em menos de 1 dia'
                      : `Em ritmo de exaustão em ~${Math.round(burn.daysToExhaustion)} dia${Math.round(burn.daysToExhaustion) !== 1 ? 's' : ''}`}
            </span>
          </div>
          <div className="pt-2 border-t border-border/50">
            <div className="flex items-center justify-between text-meta text-muted-foreground mb-1.5">
              <span>Meta de erro permitida</span>
              <span className="font-mono">{targets.errorBudget.toFixed(1)}%</span>
            </div>
            <Slider
              value={[targets.errorBudget]}
              min={0.1}
              max={5}
              step={0.1}
              onValueChange={(v) => setTargets({ errorBudget: v[0] })}
              aria-label="Error budget mensal permitido"
            />
          </div>
        </div>

        {/* Timeline */}
        <div className="mt-4 pt-4 border-t border-border/50">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-3.5 w-3.5 text-muted-foreground" />
              <h4 className="text-meta font-heading font-semibold text-foreground">
                Timeline de violações ({activeWindow.label})
              </h4>
            </div>
            <span className="text-meta text-muted-foreground">
              {activeWindow.buckets} bucket{activeWindow.buckets !== 1 ? 's' : ''}
              <span className="hidden sm:inline"> · hover para detalhes</span>
              <span className="sm:hidden"> · toque p/ detalhes</span>
            </span>
          </div>
          {loading ? (
            <TimelineSkeleton buckets={activeWindow.buckets} />
          ) : windowedTraces.length === 0 ? (
            <EmptyTimelineState variant="no-data" windowLabel={activeWindow.label} />
          ) : timeline.every((b) => b.matchedRules.length === 0) ? (
            <>
              <SLOViolationTimeline
                data={timeline}
                daily={daily}
                onDayClick={onDayClick}
                onViolationClick={handleViolationClick}
              />
              <EmptyTimelineState
                variant="no-violations"
                windowLabel={activeWindow.label}
                traceCount={windowedTraces.length}
              />
            </>
          ) : (
            <SLOViolationTimeline
              data={timeline}
              daily={daily}
              onDayClick={onDayClick}
              onViolationClick={handleViolationClick}
            />
          )}
          <div className="flex items-center gap-x-3 gap-y-1.5 mt-3 text-meta text-muted-foreground flex-wrap">
            <LegendDot color="bg-nexus-emerald" label="Saudável" />
            <LegendDot color="bg-nexus-amber" label="Acima de p95" />
            <LegendDot color="bg-destructive" label="Acima de p99 / erro" />
            <span className="font-mono w-full sm:w-auto sm:ml-auto sm:text-right">
              <span className="hidden sm:inline">Defaults: </span>
              p50 {DEFAULT_SLO_TARGETS.p50}ms · p95 {DEFAULT_SLO_TARGETS.p95}ms · p99{' '}
              {DEFAULT_SLO_TARGETS.p99}ms · {DEFAULT_SLO_TARGETS.availability}%
            </span>
          </div>
        </div>
      </div>

      <ViolationDrillDownDialog
        open={drillBucket !== null}
        onOpenChange={(o) => {
          if (!o) setDrillBucket(null);
        }}
        bucket={drillBucket}
        traces={windowedTraces}
        bucketMs={bucketMs}
        windowLabel={activeWindow.label}
        targets={{ p95: targets.p95, p99: targets.p99 }}
        initialKind={drillKind}
      />
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2 w-2 rounded-sm ${color}`} />
      {label}
    </span>
  );
}

function TimelineSkeleton({ buckets }: { buckets: number }) {
  const SEGMENTS = 14;
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Carregando timeline de violações"
      className="space-y-1.5"
    >
      {Array.from({ length: Math.min(buckets, 8) }).map((_, row) => (
        <div
          key={row}
          className="grid items-center gap-2 sm:gap-3 py-1.5 sm:py-1 px-2 -mx-2 grid-cols-[40px_1fr] sm:grid-cols-[44px_1fr_auto]"
        >
          <div className="h-3 w-9 rounded bg-secondary/60 animate-pulse" />
          <div className="flex items-center gap-0.5 col-start-2 sm:col-auto">
            {Array.from({ length: SEGMENTS }).map((_, i) => (
              <div
                key={i}
                className="h-2.5 flex-1 rounded-sm bg-secondary/60 animate-pulse"
                style={{ animationDelay: `${(row * SEGMENTS + i) * 25}ms` }}
              />
            ))}
          </div>
          <div className="hidden sm:flex items-center gap-1 min-w-[80px] justify-end">
            <div className="h-4 w-10 rounded bg-secondary/60 animate-pulse" />
          </div>
        </div>
      ))}
      <span className="sr-only">Carregando…</span>
    </div>
  );
}

function EmptyTimelineState({
  variant,
  windowLabel,
  traceCount,
}: {
  variant: 'no-data' | 'no-violations';
  windowLabel: string;
  traceCount?: number;
}) {
  if (variant === 'no-data') {
    return (
      <div
        role="status"
        className="rounded-lg border border-dashed border-border/60 bg-secondary/20 px-4 py-8 text-center"
      >
        <Activity className="h-5 w-5 mx-auto text-muted-foreground/60 mb-2" aria-hidden />
        <p className="text-meta font-medium text-foreground">
          Sem traces na janela de {windowLabel}
        </p>
        <p className="text-meta text-muted-foreground mt-1 max-w-xs mx-auto">
          Execute o agente ou amplie a janela acima para ver violações distribuídas no tempo.
        </p>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="mt-3 rounded-lg border border-nexus-emerald/30 bg-nexus-emerald/5 px-4 py-3 flex items-start gap-2.5"
    >
      <CheckCircle2 className="h-4 w-4 text-nexus-emerald shrink-0 mt-0.5" aria-hidden />
      <div className="flex-1 min-w-0">
        <p className="text-meta font-medium text-foreground">
          Tudo dentro dos SLOs nas últimas {windowLabel}
        </p>
        <p className="text-meta text-muted-foreground mt-0.5">
          {traceCount ?? 0} trace{traceCount === 1 ? '' : 's'} avaliado{traceCount === 1 ? '' : 's'}{' '}
          · nenhuma violação de p95, p99 ou erro detectada.
        </p>
      </div>
    </div>
  );
}
