/**
 * Helpers de agregação para a página de detalhes do agente.
 * Calcula percentis, séries diárias e SLOs a partir de traces + usage existentes.
 */
import type { AgentTrace, AgentUsage } from '@/services/agentsService';
import { DEFAULT_SLO_TARGETS } from '@/hooks/useAgentSLOTargets';

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export interface DailyPoint {
  date: string; // ISO yyyy-mm-dd
  label: string; // "12/04"
  requests: number;
  cost: number;
  tokens: number;
  avgLatency: number;
}

/** Constrói série diária dos últimos N dias preenchendo zeros. */
export function buildDailySeries(usage: AgentUsage[], days = 14): DailyPoint[] {
  const map = new Map<string, AgentUsage>();
  usage.forEach((u) => map.set(u.date, u));

  const out: DailyPoint[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const iso = d.toISOString().split('T')[0];
    const row = map.get(iso);
    out.push({
      date: iso,
      label: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`,
      requests: row?.requests ?? 0,
      cost: Number(row?.total_cost_usd ?? 0),
      tokens: Number((row?.tokens_input ?? 0) + (row?.tokens_output ?? 0)),
      avgLatency: Number(row?.avg_latency_ms ?? 0),
    });
  }
  return out;
}

export interface SLOMetrics {
  totalTraces: number;
  successCount: number;
  errorCount: number;
  warningCount: number;
  successRate: number; // 0..100
  errorRate: number; // 0..100
  p50: number;
  p95: number;
  p99: number;
  avgLatency: number;
  avgCost: number;
  totalTokens: number;
}

export function computeSLO(traces: AgentTrace[]): SLOMetrics {
  const lat = traces.map((t) => Number(t.latency_ms ?? 0)).filter((n) => n > 0);
  const total = traces.length;
  const errors = traces.filter((t) => t.level === 'error' || t.level === 'critical').length;
  const warnings = traces.filter((t) => t.level === 'warning' || t.level === 'warn').length;
  const success = total - errors;
  const totalCost = traces.reduce((s, t) => s + Number(t.cost_usd ?? 0), 0);
  const totalTokens = traces.reduce((s, t) => s + Number(t.tokens_used ?? 0), 0);

  return {
    totalTraces: total,
    successCount: success,
    errorCount: errors,
    warningCount: warnings,
    successRate: total > 0 ? (success / total) * 100 : 100,
    errorRate: total > 0 ? (errors / total) * 100 : 0,
    p50: Math.round(percentile(lat, 50)),
    p95: Math.round(percentile(lat, 95)),
    p99: Math.round(percentile(lat, 99)),
    avgLatency: lat.length > 0 ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : 0,
    avgCost: total > 0 ? totalCost / total : 0,
    totalTokens,
  };
}

export interface SLOTarget {
  label: string;
  value: number;
  target: number;
  unit: string;
  inverted?: boolean; // true = menor é melhor (latência, erro)
}

export function buildSLOTargets(slo: SLOMetrics): SLOTarget[] {
  return [
    {
      label: 'Disponibilidade',
      value: slo.successRate,
      target: DEFAULT_SLO_TARGETS.availability,
      unit: '%',
    },
    {
      label: 'Taxa de erro',
      value: slo.errorRate,
      target: DEFAULT_SLO_TARGETS.errorBudget,
      unit: '%',
      inverted: true,
    },
    {
      label: 'Latência p95',
      value: slo.p95,
      target: DEFAULT_SLO_TARGETS.p95,
      unit: 'ms',
      inverted: true,
    },
    {
      label: 'Latência p99',
      value: slo.p99,
      target: DEFAULT_SLO_TARGETS.p99,
      unit: 'ms',
      inverted: true,
    },
  ];
}

/**
 * Abaixo deste percentual do alvo (valores maiores sao melhores) o SLO vira
 * critico; entre ele e o alvo, atencao. Fonte unica da faixa.
 */
export const SLO_WARNING_RATIO = 0.99;

export function sloHealth(t: SLOTarget): 'healthy' | 'warning' | 'critical' {
  if (t.inverted) {
    if (t.value <= t.target) return 'healthy';
    if (t.value <= t.target * 1.5) return 'warning';
    return 'critical';
  }
  if (t.value >= t.target) return 'healthy';
  // Fronteira unica de 0.99 do alvo (era 0.95, que classificava 95% do alvo
  // como atencao). Vale para toda a tela: painel, PDF e relatorio.
  if (t.value >= t.target * SLO_WARNING_RATIO) return 'warning';
  return 'critical';
}

export interface KPIComparison {
  current: number;
  previous: number;
  deltaAbs: number;
  /**
   * Magnitude do delta exibida no UI. Para a maioria dos KPIs é a variação
   * percentual relativa (`%`). Para taxas que já são percentuais (como Taxa
   * de sucesso) usamos pontos percentuais (`pp`) — mais intuitivo do que a
   * variação relativa de uma taxa.
   */
  deltaPct: number;
  /** Unidade do `deltaPct` para exibição. Default: '%'. */
  deltaUnit?: '%' | 'pp';
  hasPrev: boolean;
  trend: 'up' | 'down' | 'flat';
  isPositive: boolean;
  inverted: boolean;
}

/** Média da janela ponderada por `weight`; dias de peso zero (sem tráfego) não entram. */
function mediaPonderada(
  dias: DailyPoint[],
  pick: (d: DailyPoint) => number,
  weight: (d: DailyPoint) => number,
): number {
  const peso = dias.reduce((s, d) => s + weight(d), 0);
  return peso > 0 ? dias.reduce((s, d) => s + pick(d) * weight(d), 0) / peso : 0;
}

/** Peso da latência média diária: as requisições do dia; dia sem latência medida não conta. */
export const pesoDaLatencia = (d: DailyPoint) => (d.avgLatency > 0 ? d.requests : 0);

/**
 * Compara janela atual (últimos `window` dias) vs janela anterior. Sem `weight` os dias são
 * somados (requisições, custo, tokens); com ele a janela vira média ponderada (latência).
 */
export function compareWindows(
  daily: DailyPoint[],
  pick: (d: DailyPoint) => number,
  opts: { inverted?: boolean; window?: number; weight?: (d: DailyPoint) => number } = {},
): KPIComparison {
  const window = opts.window ?? 7;
  const inverted = !!opts.inverted;
  const last = daily.slice(-window);
  const prev = daily.slice(-window * 2, -window);
  const { weight } = opts;
  const agrega = (dias: DailyPoint[]) =>
    weight ? mediaPonderada(dias, pick, weight) : dias.reduce((s, d) => s + pick(d), 0);
  const current = agrega(last);
  const previous = agrega(prev);
  // Média sem medição na janela atual não é queda para zero: não há o que comparar.
  const hasPrev = prev.length > 0 && previous > 0 && (!weight || current > 0);
  const deltaAbs = current - previous;
  const deltaPct = hasPrev ? (deltaAbs / previous) * 100 : 0;
  const absPct = Math.abs(deltaPct);
  const trend: 'up' | 'down' | 'flat' = absPct <= 1 ? 'flat' : deltaPct > 0 ? 'up' : 'down';
  // positivo = bom; quando inverted, queda é boa
  const isPositive = inverted ? deltaPct < 0 : deltaPct > 0;
  return { current, previous, deltaAbs, deltaPct, hasPrev, trend, isPositive, inverted };
}

/**
 * Compara taxa de sucesso (%) entre janela atual e anterior.
 * Convenções:
 *   - `current`/`previous` em % (0..100)
 *   - `deltaAbs` em pontos percentuais (pp)
 *   - `deltaPct` reflete a variação em **pp** (mais intuitivo para taxas), não
 *     o crescimento relativo. `deltaUnit = 'pp'`.
 *   - "Maior é melhor": `isPositive` é `true` quando a taxa cresceu.
 */
export function compareSuccessRateWindows(traces: AgentTrace[], window = 7): KPIComparison {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const cutCurrent = new Date(today);
  cutCurrent.setDate(today.getDate() - window + 1);
  const cutPrev = new Date(today);
  cutPrev.setDate(today.getDate() - window * 2 + 1);

  let curTotal = 0,
    curErr = 0,
    prevTotal = 0,
    prevErr = 0;
  for (const t of traces) {
    const created = (t as { created_at?: string }).created_at;
    if (!created) continue;
    const d = new Date(created);
    d.setHours(0, 0, 0, 0);
    const isErr = t.level === 'error' || t.level === 'critical';
    if (d >= cutCurrent && d <= today) {
      curTotal++;
      if (isErr) curErr++;
    } else if (d >= cutPrev && d < cutCurrent) {
      prevTotal++;
      if (isErr) prevErr++;
    }
  }
  const current = curTotal > 0 ? ((curTotal - curErr) / curTotal) * 100 : 0;
  const previous = prevTotal > 0 ? ((prevTotal - prevErr) / prevTotal) * 100 : 0;
  const hasPrev = prevTotal > 0;
  const deltaAbs = current - previous; // em pontos percentuais
  const deltaPct = hasPrev ? deltaAbs : 0; // mostramos pp, não % relativo
  // ~0.1pp considerado ruído estatístico (≈ 1 erro em 1000 requisições)
  const trend: 'up' | 'down' | 'flat' =
    !hasPrev || Math.abs(deltaAbs) < 0.1 ? 'flat' : deltaAbs > 0 ? 'up' : 'down';
  // Maior taxa de sucesso é sempre melhor.
  const isPositive = deltaAbs > 0;
  return {
    current,
    previous,
    deltaAbs,
    deltaPct,
    deltaUnit: 'pp',
    hasPrev,
    trend,
    isPositive,
    inverted: false,
  };
}

/**
 * Tamanho da variação em escala comum, para ordenar KPIs entre si. Taxa de sucesso varia em
 * pontos percentuais; aqui ela conta pela variação relativa da taxa de erro (99% → 98% dobra
 * o erro), que se compara com a variação relativa de custo, latência e volume.
 */
export function magnitudeRelativa(cmp: KPIComparison): number {
  if (cmp.deltaUnit !== 'pp') return Math.abs(cmp.deltaPct);
  return (Math.abs(cmp.deltaAbs) / Math.max(100 - cmp.previous, 0.1)) * 100;
}

export function formatCost(v: number): string {
  if (v >= 1) return `$${v.toFixed(2)}`;
  return `$${v.toFixed(4)}`;
}

export function formatNumber(v: number): string {
  return v.toLocaleString('pt-BR');
}

const DIAS_DO_MES = 30;

/**
 * Projeta o error budget do mês (30 dias) a partir da taxa de erro da janela observada.
 *
 * `consumedPct` é quanto do budget o mês inteiro gastaria nesse ritmo. `daysToExhaustion` conta
 * a partir de agora e desconta o que a própria janela já gastou: por isso depende de `windowMs`.
 * É `null` quando não há traces ou quando o ritmo não esgota o budget dentro do mês.
 */
export function computeBudgetBurn(
  slo: SLOMetrics,
  errorBudgetPct: number,
  windowMs: number,
): {
  consumedPct: number;
  daysToExhaustion: number | null;
  status: 'healthy' | 'warning' | 'critical';
} {
  if (slo.totalTraces === 0 || errorBudgetPct <= 0) {
    return { consumedPct: 0, daysToExhaustion: null, status: 'healthy' };
  }
  const ritmo = slo.errorRate / errorBudgetPct;
  const consumedPct = Math.min(999, ritmo * 100);
  const diasObservados = windowMs / 86_400_000;
  const daysToExhaustion =
    ritmo > 1 ? Math.max(0, Math.round((DIAS_DO_MES / ritmo - diasObservados) * 10) / 10) : null;
  const status: 'healthy' | 'warning' | 'critical' =
    consumedPct >= 100 ? 'critical' : consumedPct >= 70 ? 'warning' : 'healthy';
  return { consumedPct, daysToExhaustion, status };
}

export type ViolationRule = 'p95' | 'p99' | 'error';

export interface ViolationDay {
  date: string;
  label: string;
  p95Violations: number;
  p99Violations: number;
  errors: number;
  total: number;
  /** Bucket-level latency percentiles (computed from traces in the bucket). */
  p50Ms: number;
  p95Ms: number;
  /** Worst latency observed in the bucket — useful to show the "exceeded by" delta. */
  maxLatencyMs: number;
  /** Thresholds applied to this bucket (echoed for tooltip display). */
  thresholds: { p95: number; p99: number };
  /** Distinct rules that matched at least one trace in this bucket. */
  matchedRules: ViolationRule[];
}

/** Agrupa traces por dia e conta violações vs. metas. */
export function buildViolationTimeline(
  traces: AgentTrace[],
  targets: { p95: number; p99: number },
  days = 14,
): ViolationDay[] {
  const map = new Map<string, ViolationDay>();
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // bucket -> latency samples (for percentile recomputation)
  const samples = new Map<string, number[]>();

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const iso = d.toISOString().split('T')[0];
    map.set(iso, {
      date: iso,
      label: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`,
      p95Violations: 0,
      p99Violations: 0,
      errors: 0,
      total: 0,
      p50Ms: 0,
      p95Ms: 0,
      maxLatencyMs: 0,
      thresholds: { p95: targets.p95, p99: targets.p99 },
      matchedRules: [],
    });
    samples.set(iso, []);
  }

  traces.forEach((t) => {
    const created = (t as { created_at?: string }).created_at;
    if (!created) return;
    const iso = new Date(created).toISOString().split('T')[0];
    const day = map.get(iso);
    if (!day) return;
    day.total += 1;
    const lat = Number(t.latency_ms ?? 0);
    samples.get(iso)?.push(lat);
    if (lat > day.maxLatencyMs) day.maxLatencyMs = lat;
    if (lat > targets.p99) day.p99Violations += 1;
    else if (lat > targets.p95) day.p95Violations += 1;
    if (t.level === 'error' || t.level === 'critical') day.errors += 1;
  });

  // Finalize percentiles + matched rules per bucket
  map.forEach((day, iso) => {
    const arr = samples.get(iso) ?? [];
    day.p50Ms = Math.round(percentile(arr, 50));
    day.p95Ms = Math.round(percentile(arr, 95));
    const rules: ViolationRule[] = [];
    if (day.p95Violations > 0) rules.push('p95');
    if (day.p99Violations > 0) rules.push('p99');
    if (day.errors > 0) rules.push('error');
    day.matchedRules = rules;
  });

  return Array.from(map.values());
}

/**
 * Builds a violation timeline divided into N buckets covering the last `windowMs`.
 * Buckets are labeled as "HH:mm" for sub-day windows and "DD/MM" otherwise.
 * Useful for ad-hoc evaluation windows (1h, 6h, 24h, 7d, 30d…).
 */
export function buildViolationBuckets(
  traces: AgentTrace[],
  targets: { p95: number; p99: number },
  windowMs: number,
  bucketCount = 14,
): ViolationDay[] {
  const now = Date.now();
  const start = now - windowMs;
  const bucketMs = windowMs / bucketCount;
  const useTimeLabel = windowMs <= 24 * 60 * 60 * 1000;

  const buckets: ViolationDay[] = [];
  const samples: number[][] = [];
  for (let i = 0; i < bucketCount; i++) {
    const bucketStart = new Date(start + i * bucketMs);
    let label: string;
    if (useTimeLabel) {
      label = `${String(bucketStart.getHours()).padStart(2, '0')}:${String(bucketStart.getMinutes()).padStart(2, '0')}`;
    } else {
      label = `${String(bucketStart.getDate()).padStart(2, '0')}/${String(bucketStart.getMonth() + 1).padStart(2, '0')}`;
    }
    buckets.push({
      date: bucketStart.toISOString(),
      label,
      p95Violations: 0,
      p99Violations: 0,
      errors: 0,
      total: 0,
      p50Ms: 0,
      p95Ms: 0,
      maxLatencyMs: 0,
      thresholds: { p95: targets.p95, p99: targets.p99 },
      matchedRules: [],
    });
    samples.push([]);
  }

  traces.forEach((t) => {
    const created = (t as { created_at?: string }).created_at;
    if (!created) return;
    const ts = new Date(created).getTime();
    if (ts < start || ts > now) return;
    const idx = Math.min(bucketCount - 1, Math.max(0, Math.floor((ts - start) / bucketMs)));
    const b = buckets[idx];
    b.total += 1;
    const lat = Number(t.latency_ms ?? 0);
    samples[idx].push(lat);
    if (lat > b.maxLatencyMs) b.maxLatencyMs = lat;
    if (lat > targets.p99) b.p99Violations += 1;
    else if (lat > targets.p95) b.p95Violations += 1;
    if (t.level === 'error' || t.level === 'critical') b.errors += 1;
  });

  buckets.forEach((b, i) => {
    const arr = samples[i];
    b.p50Ms = Math.round(percentile(arr, 50));
    b.p95Ms = Math.round(percentile(arr, 95));
    const rules: ViolationRule[] = [];
    if (b.p95Violations > 0) rules.push('p95');
    if (b.p99Violations > 0) rules.push('p99');
    if (b.errors > 0) rules.push('error');
    b.matchedRules = rules;
  });

  return buckets;
}

/** Filtra traces que caem dentro da janela de `windowMs` a partir de agora. */
export function filterTracesByWindow(traces: AgentTrace[], windowMs: number): AgentTrace[] {
  const cutoff = Date.now() - windowMs;
  return traces.filter((t) => {
    const created = (t as { created_at?: string }).created_at;
    if (!created) return false;
    return new Date(created).getTime() >= cutoff;
  });
}
