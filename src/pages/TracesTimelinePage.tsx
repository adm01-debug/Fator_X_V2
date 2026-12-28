/**
 * TracesTimelinePage — Observabilidade LangSmith-grade
 *
 * Lê de `trace_events` (event_type='trace_complete') para reconstruir
 * traces com hierarquia de spans (parent_span_id), exibindo waterfall
 * interativo via SpanTreeView, filtros avançados (cost/latency/status/kind),
 * heatmap por tipo de span, e export OTLP-compatible JSON.
 */
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Clock,
  DollarSign,
  Filter,
  GitBranch,
  Search,
  Zap,
  AlertTriangle,
  Download,
  RefreshCw,
  Activity,
  TrendingUp,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Slider } from '@/components/ui/slider';
import { PageHeader } from '@/components/shared/PageHeader';
import { SpanTreeView, type SpanLike } from '@/components/monitoring/SpanTreeView';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';
import { toast } from 'sonner';
import type { DbRow } from '@/types/dbRow';
import { MetricCard } from '@/components/shared/MetricCard';
import { formatNumber } from '@/lib/format';

interface TraceRecord {
  trace_id: string;
  agent_id?: string | null;
  session_id?: string | null;
  workflow_id?: string | null;
  duration_ms: number;
  status: 'ok' | 'error' | 'running';
  span_count: number;
  spans: SpanLike[];
  start_time: number;
  cost_usd: number;
  tokens: number;
  has_error: boolean;
  error_message?: string;
}

const STATUS_BADGE: Record<string, string> = {
  ok: 'bg-nexus-emerald/15 text-nexus-emerald border-nexus-emerald/30',
  error: 'bg-destructive/15 text-destructive border-destructive/30',
  running: 'bg-nexus-amber/15 text-nexus-amber border-nexus-amber/30',
};

const KIND_HEAT_COLOR: Record<string, string> = {
  llm: 'bg-nexus-blue/70',
  tool: 'bg-nexus-amber/70',
  rag: 'bg-nexus-violet/70',
  guardrail: 'bg-destructive/70',
  workflow: 'bg-primary/70',
  http: 'bg-nexus-emerald/70',
  db: 'bg-nexus-yellow/70',
  custom: 'bg-muted-foreground/50',
};

export default function TracesTimelinePage() {
  const [traces, setTraces] = useState<TraceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchParams] = useSearchParams();
  // Deep link de `?q=<trace_id>` (ex.: "Ver Trace" do WhatsAppLiveConsole).
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [kindFilter, setKindFilter] = useState<string>('all');
  const [minLatency, setMinLatency] = useState(0);
  const [minCost, setMinCost] = useState(0);
  const [selected, setSelected] = useState<TraceRecord | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  // KPIs, heatmap e p95 agregam tudo o que foi carregado, entao paginar daria totais
  // parciais; crescer a janela sob demanda mantem a agregacao correta.
  const [limite, setLimite] = useState(200);
  const [totalDisponivel, setTotalDisponivel] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const { data, error, count } = await supabaseExternal
          .from('trace_events')
          .select('id,event_type,data,created_at', { count: 'exact' })
          .eq('event_type', 'trace_complete')
          .order('created_at', { ascending: false })
          .range(0, limite - 1);
        if (error) throw error;

        const records: TraceRecord[] = (data ?? []).map((row: DbRow) => {
          const d = (row.data ?? {}) as Record<string, unknown>;
          const spans = (Array.isArray(d.spans) ? d.spans : []) as SpanLike[];
          let cost = 0;
          let tokens = 0;
          let errMsg: string | undefined;
          for (const s of spans) {
            const a = s.attributes ?? {};
            cost += Number(a['cost.usd'] ?? 0);
            tokens +=
              Number(a['gen_ai.usage.input_tokens'] ?? 0) +
              Number(a['gen_ai.usage.output_tokens'] ?? 0);
            if (s.status === 'error' && !errMsg) errMsg = s.status_message;
          }
          const status = String(d.status ?? 'ok') as 'ok' | 'error' | 'running';
          return {
            trace_id: String(d.trace_id ?? row.id),
            agent_id: (d.agent_id as string) ?? null,
            session_id: (d.session_id as string) ?? null,
            workflow_id: (d.workflow_id as string) ?? null,
            duration_ms: Number(d.duration_ms ?? 0),
            status,
            span_count: Number(d.span_count ?? spans.length),
            spans,
            start_time: spans[0]?.start_time ?? new Date(row.created_at ?? Date.now()).getTime(),
            cost_usd: cost,
            tokens,
            has_error: status === 'error' || spans.some((s) => s.status === 'error'),
            error_message: errMsg,
          };
        });

        if (active) {
          setTraces(records);
          setTotalDisponivel(count ?? records.length);
        }
      } catch (e) {
        logger.error('Failed to load traces', e);
        if (active) toast.error('Falha ao carregar traces');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshKey, limite]);

  // Aggregate kind frequency for heatmap
  const kindStats = useMemo(() => {
    const stats: Record<string, { count: number; totalMs: number }> = {};
    for (const t of traces) {
      for (const s of t.spans) {
        const k = s.kind ?? 'custom';
        if (!stats[k]) stats[k] = { count: 0, totalMs: 0 };
        stats[k].count++;
        stats[k].totalMs += s.duration_ms ?? 0;
      }
    }
    return Object.entries(stats)
      .map(([kind, v]) => ({ kind, count: v.count, avgMs: v.count > 0 ? v.totalMs / v.count : 0 }))
      .sort((a, b) => b.count - a.count);
  }, [traces]);

  const maxKindCount = Math.max(...kindStats.map((k) => k.count), 1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return traces.filter((t) => {
      if (statusFilter === 'errors' && !t.has_error) return false;
      if (statusFilter === 'success' && t.has_error) return false;
      if (kindFilter !== 'all' && !t.spans.some((s) => s.kind === kindFilter)) return false;
      if (t.duration_ms < minLatency) return false;
      if (t.cost_usd < minCost) return false;
      if (q) {
        const hay =
          `${t.trace_id} ${t.agent_id ?? ''} ${t.workflow_id ?? ''} ${t.spans.map((s) => s.name).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [traces, search, statusFilter, kindFilter, minLatency, minCost]);

  const totals = useMemo(
    () => ({
      traces: filtered.length,
      spans: filtered.reduce((s, t) => s + t.span_count, 0),
      cost: filtered.reduce((s, t) => s + t.cost_usd, 0),
      tokens: filtered.reduce((s, t) => s + t.tokens, 0),
      errors: filtered.filter((t) => t.has_error).length,
      p95: percentile(
        filtered.map((t) => t.duration_ms),
        0.95,
      ),
    }),
    [filtered],
  );

  // Abre a execucao mais recente para o painel da direita nunca comecar vazio.
  useEffect(() => {
    if (loading) return;
    setSelected((atual) => {
      if (atual && filtered.some((t) => t.trace_id === atual.trace_id)) return atual;
      return filtered[0] ?? null;
    });
  }, [loading, filtered]);

  const [filtrosAbertos, setFiltrosAbertos] = useState(false);

  const handleExportOTLP = () => {
    if (!selected) return;
    const otlp = {
      resourceSpans: [
        {
          resource: {
            attributes: [
              { key: 'service.name', value: { stringValue: 'nexus-agents-studio' } },
              { key: 'agent.id', value: { stringValue: selected.agent_id ?? 'unknown' } },
            ],
          },
          scopeSpans: [
            {
              scope: { name: 'nexus-tracing', version: '1.0' },
              spans: selected.spans.map((s) => ({
                traceId: selected.trace_id,
                spanId: s.span_id,
                parentSpanId: s.parent_span_id,
                name: s.name,
                kind: s.kind,
                startTimeUnixNano: String(s.start_time * 1_000_000),
                endTimeUnixNano: s.end_time ? String(s.end_time * 1_000_000) : null,
                status: {
                  code: s.status === 'ok' ? 1 : s.status === 'error' ? 2 : 0,
                  message: s.status_message,
                },
                attributes: Object.entries(s.attributes ?? {}).map(([key, value]) => ({
                  key,
                  value: { stringValue: String(value) },
                })),
              })),
            },
          ],
        },
      ],
    };
    const blob = new Blob([JSON.stringify(otlp, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trace-${selected.trace_id.slice(0, 8)}-otlp.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Trace exportado em formato OTLP');
  };

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1600px] mx-auto animate-page-enter">
      <PageHeader
        title="Traces & Observabilidade"
        description="Timeline interativa LangSmith-grade — waterfall hierárquico de spans, heatmap por tipo, filtros avançados e export OTLP."
        actions={
          <Button variant="outline" size="sm" onClick={() => setRefreshKey((k) => k + 1)}>
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Atualizar
          </Button>
        }
      />

      {/* KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-6 gap-3">
        <MetricCard compact title="Traces" value={totals.traces.toString()} icon={Activity} />
        <MetricCard compact title="Spans" value={totals.spans.toString()} icon={Zap} />
        <MetricCard
          compact
          title="Custo total"
          value={`$${formatNumber(totals.cost, 4)}`}
          icon={DollarSign}
        />
        <MetricCard compact title="Tokens" value={formatNumber(totals.tokens)} icon={TrendingUp} />
        <MetricCard
          compact
          title="Latência p95"
          value={`${formatNumber(totals.p95, 0)}ms`}
          icon={Clock}
        />
        <MetricCard
          compact
          title="Erros"
          value={totals.errors.toString()}
          icon={AlertTriangle}
          tone={totals.errors > 0 ? 'danger' : 'default'}
        />
      </div>

      {/* Heatmap por kind */}
      {kindStats.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-body-sm flex items-center gap-2">
              <Activity className="h-4 w-4" /> Distribuição por tipo de span
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2">
              {kindStats.map((k) => (
                <button
                  type="button"
                  key={k.kind}
                  onClick={() => setKindFilter(kindFilter === k.kind ? 'all' : k.kind)}
                  className={`group p-2 rounded-md border text-left transition-all ${
                    kindFilter === k.kind
                      ? 'border-primary bg-primary/5'
                      : 'border-border/40 hover:border-primary/40'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-meta font-medium uppercase">{k.kind}</span>
                    <span className="text-meta text-muted-foreground">{k.count}</span>
                  </div>
                  <div className="h-1.5 bg-muted/30 rounded-full overflow-hidden mb-1">
                    <div
                      className={`h-full rounded-full ${KIND_HEAT_COLOR[k.kind] ?? KIND_HEAT_COLOR.custom}`}
                      style={{ width: `${(k.count / maxKindCount) * 100}%` }}
                    />
                  </div>
                  <div className="text-meta text-muted-foreground">
                    {formatNumber(k.avgMs, 0)}ms média
                  </div>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[440px_1fr] gap-4">
        {/* Sessions list */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-body-sm flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <Filter className="h-4 w-4" /> Traces
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-meta lg:hidden"
                aria-expanded={filtrosAbertos}
                onClick={() => setFiltrosAbertos((v) => !v)}
              >
                {filtrosAbertos ? 'Ocultar filtros' : 'Filtros'}
              </Button>
            </CardTitle>
            <div className={cn('space-y-2 mt-3', !filtrosAbertos && 'hidden lg:block')}>
              <div className="relative">
                <Search className="h-3.5 w-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar trace_id, agent, span name..."
                  className="h-8 pl-7 text-meta"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="h-8 text-meta" aria-label="Filtro de status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos status</SelectItem>
                    <SelectItem value="success">✅ Sucesso</SelectItem>
                    <SelectItem value="errors">❌ Com erro</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={kindFilter} onValueChange={setKindFilter}>
                  <SelectTrigger className="h-8 text-meta" aria-label="Filtro de kinds">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos kinds</SelectItem>
                    {kindStats.map((k) => (
                      <SelectItem key={k.kind} value={k.kind}>
                        {k.kind} ({k.count})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <div className="flex items-center justify-between text-meta text-muted-foreground mb-1">
                  <span>Latência min</span>
                  <span className="font-mono">{minLatency}ms</span>
                </div>
                <Slider
                  value={[minLatency]}
                  onValueChange={(v) => setMinLatency(v[0])}
                  max={10000}
                  step={100}
                />
              </div>
              <div>
                <div className="flex items-center justify-between text-meta text-muted-foreground mb-1">
                  <span>Custo min</span>
                  <span className="font-mono">${formatNumber(minCost, 4)}</span>
                </div>
                <Slider
                  value={[minCost * 10000]}
                  onValueChange={(v) => setMinCost(v[0] / 10000)}
                  max={1000}
                  step={1}
                />
              </div>
            </div>
          </CardHeader>
          {totalDisponivel !== null && traces.length < totalDisponivel && !loading && (
            <div className="px-4 pb-3 flex flex-wrap items-center justify-between gap-3 text-meta text-muted-foreground">
              <span>
                Mostrando {traces.length} de {totalDisponivel} traces mais recentes — KPIs, heatmap
                e p95 consideram esta janela.
              </span>
              <Button variant="outline" size="sm" onClick={() => setLimite((l) => l + 200)}>
                Carregar mais 200
              </Button>
            </div>
          )}
          <CardContent className="p-0">
            <ScrollArea className="h-[560px] lg:h-[600px]">
              {loading && (
                <div className="p-4 text-body-sm text-muted-foreground">Carregando traces...</div>
              )}
              {!loading && filtered.length === 0 && (
                <div className="p-6 text-center text-body-sm text-muted-foreground">
                  <Filter className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  Nenhum trace encontrado com esses filtros.
                </div>
              )}
              <div className="divide-y divide-border/40">
                {filtered.map((t) => (
                  <button
                    type="button"
                    key={t.trace_id}
                    onClick={() => setSelected(t)}
                    className={`w-full text-left p-3 hover:bg-muted/40 transition-colors ${
                      selected?.trace_id === t.trace_id
                        ? 'bg-primary/8 border-l-2 border-l-primary'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-body font-medium text-foreground truncate">
                        {t.agent_id ?? 'Sem agente'}
                      </span>
                      <Badge className={`h-4 text-meta px-1.5 ${STATUS_BADGE[t.status] || ''}`}>
                        {t.status}
                      </Badge>
                    </div>
                    <div className="text-caption text-muted-foreground truncate font-mono">
                      {new Date(t.start_time).toLocaleString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {' · '}
                      {t.trace_id.slice(0, 12)}…
                    </div>
                    <div className="flex items-center gap-2.5 text-meta text-muted-foreground flex-wrap">
                      <span className="flex items-center gap-1">
                        <Clock className="h-2.5 w-2.5" />
                        {t.duration_ms}ms
                      </span>
                      <span className="flex items-center gap-1">
                        <DollarSign className="h-2.5 w-2.5" />${formatNumber(t.cost_usd, 5)}
                      </span>
                      <span className="flex items-center gap-1">
                        <Zap className="h-2.5 w-2.5" />
                        {t.span_count}
                      </span>
                      {t.tokens > 0 && <span>{formatNumber(t.tokens)} tk</span>}
                    </div>
                    {t.has_error && t.error_message && (
                      <div className="text-meta text-destructive italic mt-1 truncate">
                        ⚠ {t.error_message}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>

        {/* Waterfall detail */}
        <Card>
          <CardHeader className="pb-3 flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="text-body-sm">Waterfall hierárquico</CardTitle>
              {selected && (
                <p className="text-meta text-muted-foreground mt-0.5 font-mono">
                  {selected.trace_id}
                </p>
              )}
            </div>
            {selected && (
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-meta"
                  onClick={handleExportOTLP}
                >
                  <Download className="h-3 w-3 mr-1" /> OTLP
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-meta"
                  onClick={() => {
                    window.location.href = `/replay-fork?trace_id=${selected.trace_id}`;
                  }}
                >
                  <GitBranch className="h-3 w-3 mr-1" /> Fork
                </Button>
              </div>
            )}
          </CardHeader>
          <CardContent>
            {!selected ? (
              <div className="h-[600px] flex flex-col items-center justify-center text-muted-foreground text-body-sm gap-2">
                <Activity className="h-8 w-8 opacity-40" />
                Selecione um trace para ver o waterfall hierárquico
              </div>
            ) : (
              <Tabs defaultValue="waterfall">
                <TabsList className="mb-3">
                  <TabsTrigger value="waterfall">Waterfall</TabsTrigger>
                  <TabsTrigger value="raw">JSON</TabsTrigger>
                  <TabsTrigger value="metrics">Métricas</TabsTrigger>
                </TabsList>

                <TabsContent value="waterfall">
                  <ScrollArea className="h-[560px]">
                    <SpanTreeView
                      spans={selected.spans}
                      traceStartTime={selected.start_time}
                      traceDurationMs={selected.duration_ms}
                    />
                  </ScrollArea>
                </TabsContent>

                <TabsContent value="raw">
                  <ScrollArea className="h-[560px]">
                    <pre className="text-meta bg-muted/30 p-3 rounded font-mono">
                      {JSON.stringify(selected, null, 2)}
                    </pre>
                  </ScrollArea>
                </TabsContent>

                <TabsContent value="metrics">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-meta">
                    <DetailMetric label="Duration" value={`${selected.duration_ms}ms`} />
                    <DetailMetric label="Spans" value={selected.span_count.toString()} />
                    <DetailMetric
                      label="Total cost"
                      value={`$${formatNumber(selected.cost_usd, 6)}`}
                    />
                    <DetailMetric label="Tokens" value={formatNumber(selected.tokens)} />
                    <DetailMetric label="Status" value={selected.status} />
                    <DetailMetric
                      label="Errors"
                      value={selected.spans.filter((s) => s.status === 'error').length.toString()}
                    />
                    <DetailMetric label="Agent ID" value={selected.agent_id ?? '—'} mono />
                    <DetailMetric label="Workflow" value={selected.workflow_id ?? '—'} mono />
                  </div>
                </TabsContent>
              </Tabs>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function DetailMetric({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="bg-muted/20 p-2.5 rounded">
      <div className="text-meta text-muted-foreground uppercase mb-0.5">{label}</div>
      <div
        className={`text-foreground ${mono ? 'font-mono text-meta' : 'text-body-sm font-semibold'}`}
      >
        {value}
      </div>
    </div>
  );
}

function percentile(arr: number[], p: number): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.ceil(sorted.length * p) - 1;
  return sorted[Math.max(0, idx)];
}
