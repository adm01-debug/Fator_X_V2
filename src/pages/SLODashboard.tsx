/**
 * Nexus Agents Studio — SLO Dashboard
 * ═══════════════════════════════════════════════════════════════
 * Real-time view of Service Level Objectives.
 * Sprint 27 — Continuous Hardening.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Check,
  Columns2,
  Download,
  Info,
  Link2,
  RefreshCw,
  TrendingUp,
  Wrench,
  Zap,
} from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { LightAreaChart } from '@/components/charts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { ManualCopyDialog } from '@/components/shared/ManualCopyDialog';
import {
  fetchEdgeSloSummary,
  fetchSLOSummary,
  fetchToolFailureSummary,
  type SLOSummary,
  type SLOToolFailureSummary,
  type SLOEdgeSummary,
} from '@/lib/slo/sloService';
import {
  SLO_TARGETS,
  errorBudgetStatus,
  latencyStatus,
  statusBg,
  statusColor,
  statusLabel,
  successRateStatus,
  type SLOStatus,
} from '@/lib/slo/sloTargets';
import { logger } from '@/lib/logger';
import { exportDrilldownPdf, type DrilldownSection } from '@/lib/slo/exportDrilldownPdf';
import { useDrilldownAuditLog } from '@/lib/slo/useDrilldownAuditLog';
import { DrilldownAuditPanel } from '@/components/slo/DrilldownAuditPanel';
import { toast } from 'sonner';

/** Auto-refresh interval options (ms). 0 = disabled. */
const AUTO_REFRESH_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0, label: 'Desligado' },
  { value: 30_000, label: '30 segundos' },
  { value: 60_000, label: '1 minuto' },
];
const AUTO_REFRESH_STORAGE_KEY = 'nexus.slo.autoRefreshMs';
const DEFAULT_AUTO_REFRESH_MS = 60_000;

/** Window options (hours). Used to validate the URL param. */
const WINDOW_OPTIONS = [1, 6, 24, 168] as const;
const DEFAULT_WINDOW_HOURS = 24;
const WINDOW_HOURS_STORAGE_KEY = 'nexus.slo.windowHours';
const COMPARE_HOURS_STORAGE_KEY = 'nexus.slo.compareHours';
/** Debounce for persisting filter changes — matches the fetch debounce so
    rapid toggling doesn't thrash localStorage. */
const FILTER_PERSIST_DEBOUNCE_MS = 350;

function readStoredWindowHours(): number {
  try {
    const raw = localStorage.getItem(WINDOW_HOURS_STORAGE_KEY);
    if (raw === null) return DEFAULT_WINDOW_HOURS;
    const n = Number(raw);
    return (WINDOW_OPTIONS as readonly number[]).includes(n) ? n : DEFAULT_WINDOW_HOURS;
  } catch {
    return DEFAULT_WINDOW_HOURS;
  }
}
function readStoredCompareHours(): number {
  try {
    const raw = localStorage.getItem(COMPARE_HOURS_STORAGE_KEY);
    if (raw === null) return 0;
    const n = Number(raw);
    if (n === 0) return 0;
    return (WINDOW_OPTIONS as readonly number[]).includes(n) ? n : 0;
  } catch {
    return 0;
  }
}

// URL query param keys — short on purpose so shared links stay clean.
const QP_WINDOW = 'w';
const QP_AUTO = 'auto';
const QP_COMPARE = 'cmp';
const QP_FAILURE_MODES = 'fm';
const QP_NAME = 'n';
const QP_SELECTED = 'sel';
/** Drill-down toggle: include tool failures in error counts / latency percentiles. */
const QP_INCLUDE_TOOLS = 'tools';
/** Drill-down compare-mode: render Com vs. Sem tool failures side-by-side. */
const QP_COMPARE_TOOLS = 'cmp_tools';

/** UUID v4 sanity check — keeps malicious / malformed values out of state. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function sanitizeAgentId(raw: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  return UUID_RE.test(trimmed) ? trimmed : '';
}

const WINDOW_NAME_STORAGE_KEY = 'nexus.slo.windowName';
const WINDOW_NAME_MAX_LEN = 60;

/** Trim, collapse whitespace, enforce max length so URLs stay readable. */
function sanitizeWindowName(raw: string | null): string {
  if (!raw) return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, WINDOW_NAME_MAX_LEN);
}

function readStoredWindowName(): string {
  try {
    return sanitizeWindowName(localStorage.getItem(WINDOW_NAME_STORAGE_KEY));
  } catch {
    return '';
  }
}

/**
 * Failure modes that count toward "violations" in the timeline.
 * - `error`    → bucket has any traces with level=error
 * - `critical` → bucket P95 exceeds the P99 target (severe latency outliers)
 * - `latency`  → bucket P95 exceeds the P95 target
 * - `tool`     → bucket has traces with level=error AND event=tool.call
 * Tool failures come from the per-bucket `tool_errors` already returned by
 * `get_slo_summary`, so the filter has real data behind it.
 */
type FailureMode = 'error' | 'critical' | 'latency' | 'tool';
const ALL_FAILURE_MODES: readonly FailureMode[] = ['error', 'critical', 'latency', 'tool'] as const;
/**
 * Per-mode metadata. `swatchClass` paints the legend dot + strip cell;
 * we use distinct nexus-* tokens so the modes are visually separable
 * even for users with mild color-vision deficiency:
 *   - error    → destructive red   (failures, top severity for "did it work?")
 *   - critical → nexus-rose        (severe latency outliers, P95 > P99 target)
 *   - latency  → nexus-amber       (warning band — slow but not catastrophic)
 */
const FAILURE_MODE_META: Record<
  FailureMode,
  {
    label: string;
    description: string;
    swatchClass: string;
    /** Hex-equivalent token used inline (SVG/CSS gradients can't read Tailwind class). */
    cssVar: string;
  }
> = {
  error: {
    label: 'Erros',
    description: 'Buckets com pelo menos 1 trace com level=error',
    swatchClass: 'bg-destructive',
    cssVar: 'hsl(var(--destructive))',
  },
  critical: {
    label: 'Crítico',
    description: 'P95 do bucket excede o alvo de P99 (outliers severos)',
    swatchClass: 'bg-nexus-rose',
    cssVar: 'hsl(var(--nexus-rose))',
  },
  latency: {
    label: 'Latência',
    description: 'P95 do bucket excede o alvo de P95',
    swatchClass: 'bg-nexus-amber',
    cssVar: 'hsl(var(--nexus-amber))',
  },
  tool: {
    label: 'Falhas de ferramenta',
    description: 'Buckets com erro em chamada de ferramenta (event=tool.call)',
    swatchClass: 'bg-nexus-purple',
    cssVar: 'hsl(var(--nexus-purple))',
  },
};

/** Human-readable label for a window in hours. */
function windowLabel(hours: number): string {
  if (hours === 1) return '1h';
  if (hours < 24) return `${hours}h`;
  if (hours === 24) return '24h';
  if (hours === 168) return '7d';
  return `${hours}h`;
}

function readStoredInterval(): number {
  try {
    const raw = localStorage.getItem(AUTO_REFRESH_STORAGE_KEY);
    if (raw === null) return DEFAULT_AUTO_REFRESH_MS;
    const n = Number(raw);
    return AUTO_REFRESH_OPTIONS.some((o) => o.value === n) ? n : DEFAULT_AUTO_REFRESH_MS;
  } catch {
    return DEFAULT_AUTO_REFRESH_MS;
  }
}

/** Parse + validate `?w=` from the URL. Falls back to the provided default. */
function parseWindowParam(raw: string | null, fallback: number): number {
  if (raw === null) return fallback;
  const n = Number(raw);
  return (WINDOW_OPTIONS as readonly number[]).includes(n) ? n : fallback;
}

/** Parse + validate `?auto=` from the URL. Falls back to the provided default. */
function parseAutoParam(raw: string | null, fallback: number): number {
  if (raw === null) return fallback;
  const n = Number(raw);
  return AUTO_REFRESH_OPTIONS.some((o) => o.value === n) ? n : fallback;
}

function StatusBadge({ status }: { status: SLOStatus }) {
  const Icon = status === 'healthy' ? Check : status === 'warning' ? AlertTriangle : AlertTriangle;
  return (
    <Badge variant="outline" className={`${statusBg[status]} gap-1 font-semibold`}>
      <Icon className="h-3 w-3" />
      {statusLabel[status]}
    </Badge>
  );
}

interface MetricCardProps {
  title: string;
  value: string;
  target: string;
  status: SLOStatus;
  icon: React.ElementType;
  /** Optional comparison value (raw number) for delta computation. */
  current?: number;
  previous?: number;
  /** When true, lower is better (latency). When false, higher is better (success rate). */
  lowerIsBetter?: boolean;
  /** Formatter applied to the previous value when shown. */
  formatPrev?: (n: number) => string;
  /** Label of the comparison window (e.g. "vs 7d"). */
  compareLabel?: string;
}

function formatDelta(
  curr: number,
  prev: number,
  lowerIsBetter: boolean,
): {
  pct: number;
  isImprovement: boolean;
  arrow: '↑' | '↓' | '→';
  className: string;
} {
  if (prev === 0) {
    return { pct: 0, isImprovement: true, arrow: '→', className: 'text-muted-foreground' };
  }
  const pct = ((curr - prev) / prev) * 100;
  const arrow = pct > 0.5 ? '↑' : pct < -0.5 ? '↓' : '→';
  const isImprovement = lowerIsBetter ? pct < 0 : pct > 0;
  const className =
    Math.abs(pct) < 0.5
      ? 'text-muted-foreground'
      : isImprovement
        ? 'text-nexus-emerald'
        : 'text-destructive';
  return { pct, isImprovement, arrow, className };
}

function MetricCard({
  title,
  value,
  target,
  status,
  icon: Icon,
  current,
  previous,
  lowerIsBetter = true,
  formatPrev,
  compareLabel,
}: MetricCardProps) {
  const showDelta = current !== undefined && previous !== undefined;
  const delta = showDelta ? formatDelta(current, previous, lowerIsBetter) : null;
  return (
    <Card className="relative overflow-hidden">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-body-sm font-medium text-muted-foreground">{title}</CardTitle>
        <Icon className={`h-4 w-4 ${statusColor[status]}`} />
      </CardHeader>
      <CardContent>
        <div className={`text-2xl font-bold ${statusColor[status]}`}>{value}</div>
        <div className="flex items-center justify-between mt-2">
          <p className="text-meta text-muted-foreground">Alvo: {target}</p>
          <StatusBadge status={status} />
        </div>
        {showDelta && delta && (
          <div
            className="mt-2 pt-2 border-t border-border/40 flex items-center justify-between text-meta"
            title={`Comparado com ${compareLabel ?? 'janela anterior'}`}
          >
            <span className="text-muted-foreground font-mono">
              {compareLabel ?? 'anterior'}: {formatPrev ? formatPrev(previous!) : previous}
            </span>
            <span className={`font-mono font-semibold tabular-nums ${delta.className}`}>
              {delta.arrow} {Math.abs(delta.pct).toFixed(1)}%
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function SLODashboard() {
  // URL is the source of truth for *shareable* state (window + auto cadence).
  // localStorage stays as a per-user fallback when no param is present.
  const [searchParams, setSearchParams] = useSearchParams();

  const [summary, setSummary] = useState<SLOSummary | null>(null);
  // Falhas por ferramenta (`agent_traces` com `event = 'tool.call'`). Vem de RPC
  // separada porque o `get_slo_summary` agrega por bucket e nao tem granularidade
  // de ferramenta; `null` = ainda carregando, `disponivel=false` = nada instrumentado.
  const [toolFailures, setToolFailures] = useState<SLOToolFailureSummary | null>(null);
  // SLO por edge function (`edge_invocations`): taxa de erro e p95 de cada function.
  const [edgeSlo, setEdgeSlo] = useState<SLOEdgeSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [windowHours, setWindowHours] = useState<number>(() =>
    // URL wins; otherwise fall back to the persisted preference so reloading
    // the page (without the query string) keeps the last-used window.
    parseWindowParam(searchParams.get(QP_WINDOW), readStoredWindowHours()),
  );
  // User-controlled auto-refresh cadence. 0 = off. URL wins; otherwise fall
  // back to the persisted preference so opening the page fresh still works.
  const [autoRefreshMs, setAutoRefreshMs] = useState<number>(() =>
    parseAutoParam(searchParams.get(QP_AUTO), readStoredInterval()),
  );
  // Comparison window (0 = disabled). Encoded as `?cmp=` so a shared link
  // shows the same side-by-side view. Validated against WINDOW_OPTIONS.
  // Reload fallback: persisted preference (so the comparison sticks across reloads).
  const [compareHours, setCompareHours] = useState<number>(() => {
    const raw = searchParams.get(QP_COMPARE);
    if (raw === null) return readStoredCompareHours();
    const n = Number(raw);
    if (n === 0) return 0;
    return (WINDOW_OPTIONS as readonly number[]).includes(n) ? n : readStoredCompareHours();
  });

  // Selected agent — when set, the dashboard view is "scoped" to that agent.
  // Persisted in the URL so a shared link reproduces the same drill-down.
  // We keep the state but don't yet refetch by agent (the SLO RPC is global);
  // selection drives the highlighted row + scope chip + deep-link target.
  const [selectedAgentId, setSelectedAgentId] = useState<string>(() =>
    sanitizeAgentId(searchParams.get(QP_SELECTED)),
  );

  // When the Clipboard API is denied/unavailable, we open this modal with the
  // URL so the user can copy it manually. `null` = closed; string = open.
  const [manualCopyUrl, setManualCopyUrl] = useState<string | null>(null);

  // Custom name for this evaluation window (e.g. "Sprint 27 — pico do Black Friday").
  // URL is the source of truth (so it travels with the shared link); fallback to
  // the per-user localStorage value to remember the last name across sessions.
  const [windowName, setWindowName] = useState<string>(() => {
    const fromUrl = sanitizeWindowName(searchParams.get(QP_NAME));
    return fromUrl || readStoredWindowName();
  });
  const [compareSummary, setCompareSummary] = useState<SLOSummary | null>(null);

  // Failure-mode filters for the timeline. Each toggle controls which kind of
  // bucket is *highlighted* as a violation and counted in the violation total.
  // Persisted in URL as `?fm=` (comma-separated) so a shared link reproduces
  // the same view. `tool` is intentionally disabled — the SLO RPC doesn't yet
  // break tool failures out of the generic `error` level.
  const [failureModes, setFailureModes] = useState<Set<FailureMode>>(() => {
    const raw = searchParams.get(QP_FAILURE_MODES);
    if (raw === null) return new Set(ALL_FAILURE_MODES);
    const picked = raw
      .split(',')
      .filter((m): m is FailureMode => (ALL_FAILURE_MODES as readonly string[]).includes(m));
    return picked.length ? new Set(picked) : new Set(ALL_FAILURE_MODES);
  });
  const toggleFailureMode = useCallback((mode: FailureMode) => {
    setFailureModes((prev) => {
      const next = new Set(prev);
      if (next.has(mode)) next.delete(mode);
      else next.add(mode);
      // Always keep at least one selected to avoid an empty chart.
      if (next.size === 0) return prev;
      return next;
    });
  }, []);

  // Drill-down toggle — when off, tool-failure traces are excluded from error
  // counts and latency percentiles used by the contributors ranking. Default ON
  // (matches the previous behaviour of `error_count` including everything).
  const [includeToolFailures, setIncludeToolFailures] = useState<boolean>(() => {
    const raw = searchParams.get(QP_INCLUDE_TOOLS);
    return raw === '0' ? false : true;
  });
  // Side-by-side compare of "Com tool failures" vs "Sem tool failures" in the
  // drill-down. Off by default; persisted in the URL as `?cmp_tools=1`.
  const [compareToolModes, setCompareToolModes] = useState<boolean>(() => {
    return searchParams.get(QP_COMPARE_TOOLS) === '1';
  });

  // Audit log: tracks every meaningful filter/toggle change in this session
  // so reproductions of shared views can be inspected. Local-only (sessionStorage).
  const failureModesKey = ALL_FAILURE_MODES.filter((m) => failureModes.has(m)).join(',');
  const { entries: auditEntries, clear: clearAudit } = useDrilldownAuditLog({
    windowHours,
    compareHours,
    windowName,
    selectedAgentId,
    includeToolFailures,
    compareToolModes,
    failureModesKey,
  });

  const [lastRefreshAt, setLastRefreshAt] = useState<Date | null>(null);
  // Discreet "recomputing" indicator: lights up while a debounced filter
  // change is in flight (or the fetch is awaiting). Distinct from `refreshing`
  // (manual reload) and `loading` (initial empty state) so we never blank the
  // page during rapid filter toggling.
  const [recomputing, setRecomputing] = useState(false);
  // Short cool-down (FILTER_DEBOUNCE_MS) applied right after a window/compare
  // change so rapid clicking can't queue extra fetches before the debounce
  // fires. Controls UI disable + visual cue. Doesn't lock the auto-refresh
  // selector or the window-name input (those don't drive a refetch).
  const [filtersLocked, setFiltersLocked] = useState(false);
  const filtersLockTimerRef = useRef<number | null>(null);
  const lockFiltersBriefly = useCallback(() => {
    if (filtersLockTimerRef.current !== null) {
      window.clearTimeout(filtersLockTimerRef.current);
    }
    setFiltersLocked(true);
    filtersLockTimerRef.current = window.setTimeout(() => {
      setFiltersLocked(false);
      filtersLockTimerRef.current = null;
    }, 350);
  }, []);
  useEffect(
    () => () => {
      if (filtersLockTimerRef.current !== null) {
        window.clearTimeout(filtersLockTimerRef.current);
      }
    },
    [],
  );
  // Re-renders the "X seg atrás" pill once a second without re-fetching data.
  const [, setNowTick] = useState(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // ── URL ⇄ state sync ───────────────────────────────────────────────────
  // Write current selections back to the URL (replace, not push, so the back
  // button doesn't fill up with intermediate values). Default values are
  // omitted to keep the URL clean; non-default values are encoded so the link
  // can be shared and reopened with the exact same view.
  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    if (windowHours === DEFAULT_WINDOW_HOURS) next.delete(QP_WINDOW);
    else next.set(QP_WINDOW, String(windowHours));

    if (autoRefreshMs === DEFAULT_AUTO_REFRESH_MS) next.delete(QP_AUTO);
    else next.set(QP_AUTO, String(autoRefreshMs));

    if (compareHours <= 0) next.delete(QP_COMPARE);
    else next.set(QP_COMPARE, String(compareHours));

    // Failure-mode filters: omit when "all selected" (default), otherwise
    // serialize as a stable comma-separated list so URLs are deterministic.
    const fmArr = ALL_FAILURE_MODES.filter((m) => failureModes.has(m));
    if (fmArr.length === ALL_FAILURE_MODES.length) next.delete(QP_FAILURE_MODES);
    else next.set(QP_FAILURE_MODES, fmArr.join(','));

    // Window name: omit when empty so the URL stays minimal.
    const trimmedName = sanitizeWindowName(windowName);
    if (!trimmedName) next.delete(QP_NAME);
    else next.set(QP_NAME, trimmedName);

    // Selected agent (drill-down scope): omit when no selection so the URL
    // stays clean by default. Only valid UUIDs are written.
    const selClean = sanitizeAgentId(selectedAgentId);
    if (!selClean) next.delete(QP_SELECTED);
    else next.set(QP_SELECTED, selClean);

    // Tool-failure inclusion toggle: only serialize when toggled OFF (default ON).
    if (includeToolFailures) next.delete(QP_INCLUDE_TOOLS);
    else next.set(QP_INCLUDE_TOOLS, '0');

    // Compare-modes toggle: only serialize when ON (default OFF).
    if (compareToolModes) next.set(QP_COMPARE_TOOLS, '1');
    else next.delete(QP_COMPARE_TOOLS);

    // Avoid an infinite update loop: only call setSearchParams when the
    // serialized result actually differs from what's already in the URL.
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [
    windowHours,
    autoRefreshMs,
    compareHours,
    failureModes,
    windowName,
    selectedAgentId,
    includeToolFailures,
    compareToolModes,
    searchParams,
    setSearchParams,
  ]);

  // React to back/forward navigation (or another link that mutates the URL)
  // by re-reading the params into local state.
  useEffect(() => {
    const wFromUrl = parseWindowParam(searchParams.get(QP_WINDOW), DEFAULT_WINDOW_HOURS);
    const aFromUrl = parseAutoParam(searchParams.get(QP_AUTO), autoRefreshMs);
    const cmpRaw = searchParams.get(QP_COMPARE);
    const cmpFromUrl =
      cmpRaw === null
        ? 0
        : (WINDOW_OPTIONS as readonly number[]).includes(Number(cmpRaw))
          ? Number(cmpRaw)
          : 0;
    if (wFromUrl !== windowHours) setWindowHours(wFromUrl);
    if (aFromUrl !== autoRefreshMs) setAutoRefreshMs(aFromUrl);
    if (cmpFromUrl !== compareHours) setCompareHours(cmpFromUrl);

    const fmRaw = searchParams.get(QP_FAILURE_MODES);
    const fmFromUrl =
      fmRaw === null
        ? new Set<FailureMode>(ALL_FAILURE_MODES)
        : new Set<FailureMode>(
            fmRaw
              .split(',')
              .filter((m): m is FailureMode =>
                (ALL_FAILURE_MODES as readonly string[]).includes(m),
              ),
          );
    if (fmFromUrl.size > 0) {
      const sameMembers =
        fmFromUrl.size === failureModes.size && [...fmFromUrl].every((m) => failureModes.has(m));
      if (!sameMembers) setFailureModes(fmFromUrl);
    }

    const nameFromUrl = sanitizeWindowName(searchParams.get(QP_NAME));
    if (nameFromUrl !== sanitizeWindowName(windowName)) setWindowName(nameFromUrl);

    const selFromUrl = sanitizeAgentId(searchParams.get(QP_SELECTED));
    if (selFromUrl !== sanitizeAgentId(selectedAgentId)) setSelectedAgentId(selFromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Persist the window name per-user so opening the page in a new tab keeps
  // the last-used label even before any URL is loaded.
  useEffect(() => {
    const trimmed = sanitizeWindowName(windowName);
    try {
      if (trimmed) localStorage.setItem(WINDOW_NAME_STORAGE_KEY, trimmed);
      else localStorage.removeItem(WINDOW_NAME_STORAGE_KEY);
    } catch {
      /* quota / disabled — silently ignore */
    }
  }, [windowName]);

  // Persist windowHours / compareHours per-user with the same debounce as the
  // fetch, so a reload (or new tab without query string) restores the same
  // view. URL still wins on first mount; this only writes the latest *settled*
  // value to avoid thrashing localStorage during rapid toggling.
  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        localStorage.setItem(WINDOW_HOURS_STORAGE_KEY, String(windowHours));
      } catch {
        /* quota / disabled — ignore */
      }
    }, FILTER_PERSIST_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [windowHours]);
  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        if (compareHours > 0) localStorage.setItem(COMPARE_HOURS_STORAGE_KEY, String(compareHours));
        else localStorage.removeItem(COMPARE_HOURS_STORAGE_KEY);
      } catch {
        /* quota / disabled — ignore */
      }
    }, FILTER_PERSIST_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [compareHours]);

  // Each fetch tags itself with a monotonically-increasing token. When a
  // response arrives, we only commit it to state if the token is still the
  // most recent one — this drops responses for filter combos the user has
  // already moved past, preventing UI flicker / out-of-order writes. We
  // can't AbortController the supabase-js RPC, so this is the cleanest
  // equivalent we can do at the call site.
  const requestTokenRef = useRef(0);

  // Internal debounce-effectiveness telemetry. Surfaced as a small footer chip
  // so operators can audit whether the debounce/token guard is actually saving
  // backend calls. Not persisted — resets on page reload.
  //  • requested        = times `load()` was invoked (after debounce fired)
  //  • dropped          = responses thrown away because a newer token superseded them
  //  • lastDurationMs   = wall-clock of the most recent committed fetch
  //  • avgDurationMs    = rolling average across committed fetches
  const [debounceStats, setDebounceStats] = useState<{
    requested: number;
    dropped: number;
    lastDurationMs: number | null;
    avgDurationMs: number | null;
  }>({ requested: 0, dropped: 0, lastDurationMs: null, avgDurationMs: null });
  const committedCountRef = useRef(0);
  const totalDurationRef = useRef(0);

  // Aggregated inline error state. Replaces per-failure toasts so a burst of
  // failed requests during rapid filter toggling collapses into one banner
  // (count + last message + last timestamp) instead of N stacked toasts.
  // Cleared automatically on the next successful committed fetch.
  const [errorAgg, setErrorAgg] = useState<{
    count: number;
    lastMessage: string;
    lastAt: Date;
  } | null>(null);
  const dismissError = useCallback(() => setErrorAgg(null), []);

  const load = useCallback(
    async (showSpinner = false) => {
      const myToken = ++requestTokenRef.current;
      const startedAt = performance.now();
      setDebounceStats((s) => ({ ...s, requested: s.requested + 1 }));
      if (showSpinner) setRefreshing(true);
      try {
        // Fetch primary + comparison windows in parallel so the side-by-side
        // view updates atomically. If only one is selected, just await one.
        const [data, cmpData, toolsData, edgeData] = await Promise.all([
          fetchSLOSummary(windowHours),
          compareHours > 0 ? fetchSLOSummary(compareHours) : Promise.resolve(null),
          // Telemetria de ferramenta nao derruba o painel: se a RPC faltar (ambiente
          // sem a migration) o resumo principal continua carregando normalmente.
          fetchToolFailureSummary(windowHours).catch((err) => {
            logger.warn('Tool failure summary unavailable', err);
            return null;
          }),
          fetchEdgeSloSummary(windowHours).catch((err) => {
            logger.warn('Edge SLO summary unavailable', err);
            return null;
          }),
        ]);
        if (!isMountedRef.current) return;
        // Stale response — a newer request was kicked off after this one.
        // Drop it silently; the in-flight newer request will populate state.
        if (myToken !== requestTokenRef.current) {
          setDebounceStats((s) => ({ ...s, dropped: s.dropped + 1 }));
          return;
        }
        const durationMs = Math.round(performance.now() - startedAt);
        committedCountRef.current += 1;
        totalDurationRef.current += durationMs;
        setDebounceStats((s) => ({
          ...s,
          lastDurationMs: durationMs,
          avgDurationMs: Math.round(totalDurationRef.current / committedCountRef.current),
        }));
        setSummary(data);
        setCompareSummary(cmpData);
        setToolFailures(toolsData);
        setEdgeSlo(edgeData);
        setLastRefreshAt(new Date());
        // Successful commit clears any aggregated error state — the user can
        // see things are healthy again without us posting a "recovered" toast.
        setErrorAgg(null);
      } catch (err) {
        logger.error('Failed to load SLO summary', err);
        // Inline aggregator instead of per-failure toasts: rapid filter toggling
        // can fire several requests; we want a single banner that summarizes the
        // most recent error + how many failed since the last success.
        if (myToken === requestTokenRef.current) {
          const message = err instanceof Error ? err.message : 'Erro desconhecido';
          setErrorAgg((prev) => ({
            count: (prev?.count ?? 0) + 1,
            lastMessage: message,
            lastAt: new Date(),
          }));
        }
      } finally {
        // Only the latest request controls the spinner — stale ones don't
        // get to flip it off prematurely, and a request that resolved after
        // unmount must not touch state.
        if (isMountedRef.current && myToken === requestTokenRef.current) {
          setLoading(false);
          setRefreshing(false);
          setRecomputing(false);
        }
      }
    },
    [windowHours, compareHours],
  );

  // Initial load + scheduled auto-refresh.
  //
  // Debounce: when the user toggles filters quickly (e.g. clicks 1h → 6h →
  // 24h in rapid succession), `load` changes identity on each render. Without
  // a debounce we'd fire a request per click and racing responses could
  // overwrite each other (the token guard above protects state, but we still
  // want to spare the backend the wasted load). DEBOUNCE_MS sits below the
  // perception threshold for "snappy" UI but above typical multi-click bursts.
  const FILTER_DEBOUNCE_MS = 350;
  useEffect(() => {
    // First mount fires immediately so the page never sits empty waiting on
    // the debounce timer; subsequent loads (filter changes) wait one tick.
    const isFirstLoad = requestTokenRef.current === 0;
    const delay = isFirstLoad ? 0 : FILTER_DEBOUNCE_MS;
    // Light up the discreet "recomputing" indicator the moment a filter
    // changes — covers both the debounce window and the in-flight fetch.
    if (!isFirstLoad) setRecomputing(true);
    const timer = window.setTimeout(() => load(), delay);

    if (autoRefreshMs <= 0) return () => window.clearTimeout(timer);
    const id = window.setInterval(() => {
      // Don't pile up requests in background tabs — browsers throttle the
      // interval already, but skipping when hidden also saves the API call.
      if (document.visibilityState === 'hidden') return;
      load(false);
    }, autoRefreshMs);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(id);
    };
  }, [load, autoRefreshMs]);

  // Tick the relative-time label ("há Xs") every second.
  useEffect(() => {
    if (!lastRefreshAt) return;
    const id = window.setInterval(() => setNowTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [lastRefreshAt]);

  const handleAutoRefreshChange = (value: number) => {
    setAutoRefreshMs(value);
    try {
      localStorage.setItem(AUTO_REFRESH_STORAGE_KEY, String(value));
    } catch {
      /* quota / privacy mode — ignore */
    }
    if (value > 0) {
      const label = AUTO_REFRESH_OPTIONS.find((o) => o.value === value)?.label;
      toast.success('Auto-atualização ativada', { description: `A cada ${label}` });
    } else {
      toast.info('Auto-atualização desligada');
    }
  };

  const isEmpty = !loading && summary && summary.total_traces === 0;

  const p95Status = summary
    ? latencyStatus(summary.p95_latency_ms, SLO_TARGETS.p95LatencyMs)
    : 'healthy';
  const p99Status = summary
    ? latencyStatus(summary.p99_latency_ms, SLO_TARGETS.p99LatencyMs)
    : 'healthy';
  const successStatus = summary ? successRateStatus(summary.success_rate) : 'healthy';
  const errorBudgetConsumed =
    summary && summary.total_traces > 0
      ? Math.min(
          (((summary.error_count / summary.total_traces) * 100) / SLO_TARGETS.errorBudgetPct) * 100,
          999,
        )
      : 0;
  const budgetStatus = errorBudgetStatus(errorBudgetConsumed);

  /**
   * Classify a single timeseries bucket against the active failure-mode set.
   * A bucket counts as a "violation" when it triggers at least one selected
   * failure mode. We expose the matched modes so the chart can color-tag them.
   */
  const classifyBucket = useCallback(
    (p: { errors: number; p95_ms: number; tool_errors?: number }): FailureMode[] => {
      const matched: FailureMode[] = [];
      if (failureModes.has('error') && p.errors > 0) matched.push('error');
      if (failureModes.has('tool') && (p.tool_errors ?? 0) > 0) matched.push('tool');
      if (failureModes.has('critical') && p.p95_ms > SLO_TARGETS.p99LatencyMs)
        matched.push('critical');
      if (failureModes.has('latency') && p.p95_ms > SLO_TARGETS.p95LatencyMs)
        matched.push('latency');
      return matched;
    },
    [failureModes],
  );

  const chartData =
    summary?.timeseries.map((p) => ({
      time: new Date(p.bucket_hour).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      p95: p.p95_ms,
      p50: p.p50_ms,
      target: SLO_TARGETS.p95LatencyMs,
      // Extra fields consumed by the tooltip — not plotted as series.
      _bucket_hour: p.bucket_hour,
      _errors: p.errors,
      _total: p.total,
    })) ?? [];

  // Total violation buckets under the current filter — surfaced in the
  // comparison table and the timeline header chip.
  const filteredViolations = (summary?.timeseries ?? []).filter(
    (p) => classifyBucket(p).length > 0,
  ).length;
  const filteredViolationsCompare = (compareSummary?.timeseries ?? []).filter(
    (p) => classifyBucket(p).length > 0,
  ).length;

  /**
   * Per-mode violation counts (independent of the active filter set) so the
   * breakdown table always shows every mode side by side. A single bucket
   * can count toward multiple modes (e.g. an error bucket that's also slow).
   */
  const countByMode = useCallback((series: SLOSummary['timeseries'] | undefined) => {
    const acc: Record<FailureMode, number> = { error: 0, critical: 0, latency: 0, tool: 0 };
    for (const p of series ?? []) {
      if (p.errors > 0) acc.error += 1;
      if ((p.tool_errors ?? 0) > 0) acc.tool += 1;
      if (p.p95_ms > SLO_TARGETS.p99LatencyMs) acc.critical += 1;
      if (p.p95_ms > SLO_TARGETS.p95LatencyMs) acc.latency += 1;
    }
    return acc;
  }, []);
  const modeCountsCurrent = countByMode(summary?.timeseries);
  const modeCountsCompare = compareSummary ? countByMode(compareSummary.timeseries) : null;
  const totalBucketsCurrent = summary?.timeseries.length ?? 0;
  const totalBucketsCompare = compareSummary?.timeseries.length ?? 0;

  return (
    <div className="space-y-6 p-6 page-enter relative">
      {/* Discreet "recomputing" bar — fades in only when filter changes are
          being applied. Doesn't block clicks, doesn't blank the page. */}
      <div
        aria-hidden={!recomputing}
        className={`pointer-events-none fixed left-0 right-0 top-0 h-0.5 z-50 transition-opacity duration-200 ${
          recomputing ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="h-full w-1/3 bg-primary/70 rounded-full animate-[indeterminate_1.1s_ease-in-out_infinite]" />
      </div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-r from-foreground to-foreground/60 bg-clip-text">
            SLO Dashboard
            {sanitizeWindowName(windowName) && (
              <span
                className="ml-3 align-middle text-title-sm font-semibold text-primary bg-primary/10 border border-primary/20 px-2.5 py-0.5 rounded-md"
                title="Nome desta janela de avaliação"
              >
                {sanitizeWindowName(windowName)}
              </span>
            )}
          </h1>
          <p className="text-muted-foreground mt-1">
            Service Level Objectives — saúde do sistema em tempo real
          </p>
          {/* Scope chip — surfaces the active drill-down so a shared link's
              recipient instantly sees the view is filtered to one agent. */}
          {selectedAgentId &&
            (() => {
              const sel = summary?.top_agents.find((a) => a.agent_id === selectedAgentId);
              const label = sel?.agent_name ?? `agente ${selectedAgentId.slice(0, 8)}…`;
              return (
                <div className="mt-2 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 pl-3 pr-1 py-0.5 text-meta">
                  <span className="text-muted-foreground">Escopo:</span>
                  <span className="font-medium text-foreground">{label}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedAgentId('')}
                    className="ml-1 rounded-full p-0.5 hover:bg-primary/20 focus-ring"
                    aria-label="Remover escopo de agente"
                    title="Limpar seleção"
                  >
                    <span aria-hidden className="block h-4 w-4 leading-4 text-center">
                      ×
                    </span>
                  </button>
                </div>
              );
            })()}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Discreet "recomputing" chip — appears only while a debounced
              filter change is being applied. Live region so screen readers
              announce it without stealing focus. */}
          <span
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-meta font-medium text-primary transition-opacity duration-200 ${
              recomputing ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <span aria-hidden className="relative inline-flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full rounded-full bg-primary opacity-60 animate-ping" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary" />
            </span>
            Recalculando…
          </span>
          {/* Last-updated indicator + live pulse when auto-refresh is on */}
          {lastRefreshAt && (
            <span
              className="hidden sm:inline-flex items-center gap-1.5 text-meta font-mono text-muted-foreground"
              title={`Última atualização: ${lastRefreshAt.toLocaleString('pt-BR')}`}
            >
              {autoRefreshMs > 0 && (
                <span className="relative inline-flex h-2 w-2" aria-hidden>
                  <span className="absolute inline-flex h-full w-full rounded-full bg-nexus-emerald opacity-60 animate-ping" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-nexus-emerald" />
                </span>
              )}
              {(() => {
                const seconds = Math.max(
                  0,
                  Math.round((Date.now() - lastRefreshAt.getTime()) / 1000),
                );
                if (seconds < 60) return `há ${seconds}s`;
                const m = Math.floor(seconds / 60);
                return `há ${m}min`;
              })()}
            </span>
          )}
          <select
            value={autoRefreshMs}
            onChange={(e) => handleAutoRefreshChange(Number(e.target.value))}
            className="rounded-md border border-input bg-background px-3 py-1.5 text-body-sm focus-ring"
            aria-label="Intervalo de auto-atualização"
            title="Atualiza SLOs e timeline automaticamente"
          >
            {AUTO_REFRESH_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                Auto: {o.label}
              </option>
            ))}
          </select>
          <select
            value={windowHours}
            onChange={(e) => {
              setWindowHours(Number(e.target.value));
              lockFiltersBriefly();
            }}
            disabled={filtersLocked}
            className="rounded-md border border-input bg-background px-3 py-1.5 text-body-sm focus-ring disabled:opacity-60 disabled:cursor-not-allowed"
            aria-label="Janela de tempo"
            aria-busy={filtersLocked}
            title={filtersLocked ? 'Aguarde — aplicando última troca…' : undefined}
          >
            <option value={1}>Última 1h</option>
            <option value={6}>Últimas 6h</option>
            <option value={24}>Últimas 24h</option>
            <option value={168}>Últimos 7d</option>
          </select>
          <select
            value={compareHours}
            onChange={(e) => {
              setCompareHours(Number(e.target.value));
              lockFiltersBriefly();
            }}
            disabled={filtersLocked}
            className="rounded-md border border-input bg-background px-3 py-1.5 text-body-sm focus-ring disabled:opacity-60 disabled:cursor-not-allowed"
            aria-label="Janela de comparação"
            aria-busy={filtersLocked}
            title={
              filtersLocked
                ? 'Aguarde — aplicando última troca…'
                : 'Compara a janela atual com outra para ver tendências'
            }
          >
            <option value={0}>Comparar: —</option>
            {[1, 6, 24, 168]
              .filter((h) => h !== windowHours)
              .map((h) => (
                <option key={h} value={h}>
                  Comparar: {windowLabel(h)}
                </option>
              ))}
          </select>
          <input
            type="text"
            value={windowName}
            onChange={(e) => setWindowName(e.target.value.slice(0, WINDOW_NAME_MAX_LEN))}
            onBlur={(e) => setWindowName(sanitizeWindowName(e.target.value))}
            placeholder="Nome da janela (ex: Sprint 27)"
            maxLength={WINDOW_NAME_MAX_LEN}
            className="rounded-md border border-input bg-background px-3 py-1.5 text-body-sm focus-ring w-44 md:w-56"
            aria-label="Nome da janela de avaliação"
            title="Adicione um rótulo a esta visualização. Vai junto no link compartilhado."
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => load(true)}
            disabled={refreshing}
            aria-label="Atualizar dados manualmente"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="ml-2">Atualizar</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              const named = sanitizeWindowName(windowName);
              const sel = summary?.top_agents.find((a) => a.agent_id === selectedAgentId);
              const selName = sel?.agent_name?.trim() ?? '';

              // Build the URL with an extra `selname` param so the recipient
              // sees the agent name in the link itself (not just the UUID).
              // Also re-emit `n` (window name) to guarantee both labels travel
              // even if the current URL was loaded before the user named it.
              const u = new URL(window.location.href);
              if (selectedAgentId && selName) {
                u.searchParams.set('selname', selName.slice(0, WINDOW_NAME_MAX_LEN));
              } else {
                u.searchParams.delete('selname');
              }
              if (named) u.searchParams.set(QP_NAME, named);
              const url = u.toString();

              const scopeLabel = selectedAgentId
                ? ` · escopo: ${selName || 'agente selecionado'}`
                : '';
              const successDescription =
                (named
                  ? `Janela "${named}" · cadência e filtros preservados na URL`
                  : 'Janela e cadência preservadas na URL') + scopeLabel;

              // Clipboard API is gated by: (a) secure context (HTTPS / localhost),
              // (b) Permissions-Policy `clipboard-write`, (c) document focus,
              // (d) user activation. Any of these failing throws/rejects, so we
              // need to guard both the *existence* of the API and the async call.
              const clipboard = navigator.clipboard;
              if (!clipboard?.writeText) {
                logger.warn('Clipboard API unavailable; opening manual-copy fallback');
                setManualCopyUrl(url);
                return;
              }
              try {
                await clipboard.writeText(url);
                toast.success('Link copiado', { description: successDescription });
              } catch (err) {
                // Permission denied, focus lost, or sandboxed iframe — show
                // the manual-copy modal instead of just toasting an error.
                logger.warn('clipboard.writeText rejected; showing manual fallback', err);
                setManualCopyUrl(url);
              }
            }}
            aria-label="Copiar link compartilhável da visualização atual"
            title="Copia URL com nome da janela, agente selecionado, cadência e filtros preservados"
          >
            <Link2 className="h-4 w-4" />
            <span className="ml-2 hidden md:inline">Copiar link</span>
          </Button>
        </div>
      </div>

      {/* Aggregated inline error banner — collapses bursts of failures from
          rapid filter toggling into a single dismissible row. Cleared on the
          next successful committed fetch. */}
      {errorAgg && (
        <div
          role="alert"
          aria-live="polite"
          className="flex items-start gap-3 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-body-sm"
        >
          <AlertTriangle className="h-4 w-4 mt-0.5 text-destructive shrink-0" aria-hidden />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-semibold text-destructive">Falha ao carregar métricas SLO</span>
              {errorAgg.count > 1 && (
                <span className="rounded-full border border-destructive/40 bg-destructive/15 px-1.5 py-0.5 text-meta font-mono text-destructive">
                  {errorAgg.count} falhas agregadas
                </span>
              )}
              <span
                className="text-meta font-mono text-muted-foreground"
                title={errorAgg.lastAt.toLocaleString('pt-BR')}
              >
                · última às {errorAgg.lastAt.toLocaleTimeString('pt-BR')}
              </span>
            </div>
            <p className="mt-1 text-meta text-muted-foreground break-words">
              {errorAgg.lastMessage}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => load(true)}
              disabled={refreshing}
              aria-label="Tentar novamente"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="ml-1.5 text-meta">Tentar novamente</span>
            </Button>
            <button
              type="button"
              onClick={dismissError}
              className="rounded-md p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-ring"
              aria-label="Dispensar aviso"
              title="Dispensar"
            >
              <span aria-hidden className="block h-4 w-4 leading-4 text-center">
                ×
              </span>
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      ) : isEmpty ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <Activity className="h-12 w-12 text-muted-foreground/40 mb-4" />
            <h3 className="text-title-sm font-semibold mb-2">Sem dados ainda</h3>
            <p className="text-body-sm text-muted-foreground max-w-md">
              Execute um agente ou workflow para gerar traces — as métricas de SLO aparecerão aqui
              em tempo real.
            </p>
            <Button
              className="mt-4"
              onClick={() => {
                window.location.href = '/agents';
              }}
            >
              Ir para Agentes
            </Button>
          </CardContent>
        </Card>
      ) : (
        summary && (
          <>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <MetricCard
                title="Taxa de Sucesso"
                value={`${summary.success_rate.toFixed(2)}%`}
                target={`≥ ${SLO_TARGETS.successRatePct}%`}
                status={successStatus}
                icon={Check}
                current={summary.success_rate}
                previous={compareSummary?.success_rate}
                lowerIsBetter={false}
                formatPrev={(n) => `${n.toFixed(2)}%`}
                compareLabel={compareSummary ? `vs ${windowLabel(compareHours)}` : undefined}
              />
              <MetricCard
                title="Latência P95"
                value={`${summary.p95_latency_ms}ms`}
                target={`< ${SLO_TARGETS.p95LatencyMs}ms`}
                status={p95Status}
                icon={Zap}
                current={summary.p95_latency_ms}
                previous={compareSummary?.p95_latency_ms}
                lowerIsBetter
                formatPrev={(n) => `${n}ms`}
                compareLabel={compareSummary ? `vs ${windowLabel(compareHours)}` : undefined}
              />
              <MetricCard
                title="Latência P99"
                value={`${summary.p99_latency_ms}ms`}
                target={`< ${SLO_TARGETS.p99LatencyMs}ms`}
                status={p99Status}
                icon={TrendingUp}
                current={summary.p99_latency_ms}
                previous={compareSummary?.p99_latency_ms}
                lowerIsBetter
                formatPrev={(n) => `${n}ms`}
                compareLabel={compareSummary ? `vs ${windowLabel(compareHours)}` : undefined}
              />
              <MetricCard
                title="Error Budget Consumido"
                value={`${errorBudgetConsumed.toFixed(1)}%`}
                target={`≤ 100%`}
                status={budgetStatus}
                icon={AlertTriangle}
                current={errorBudgetConsumed}
                previous={
                  compareSummary && compareSummary.total_traces > 0
                    ? Math.min(
                        (((compareSummary.error_count / compareSummary.total_traces) * 100) /
                          SLO_TARGETS.errorBudgetPct) *
                          100,
                        999,
                      )
                    : undefined
                }
                lowerIsBetter
                formatPrev={(n) => `${n.toFixed(1)}%`}
                compareLabel={compareSummary ? `vs ${windowLabel(compareHours)}` : undefined}
              />
            </div>

            {/* Drill-down — only meaningful when a comparison window is selected,
              because "contribution to delta" needs a baseline. We surface the
              3 buckets/agents that pulled each KPI hardest, with deep links
              into the trace explorer scoped to that hour or that agent. */}
            {compareSummary &&
              (() => {
                const buckets = summary.timeseries ?? [];
                // Per-bucket trace URL — TracesTimelinePage doesn't yet read these
                // params, but we set a stable contract so the deep links keep working
                // once the page is wired to filter by from/to/agent.
                const bucketHref = (iso: string) => {
                  const from = new Date(iso);
                  const to = new Date(from.getTime() + 60 * 60 * 1000);
                  const qp = new URLSearchParams({
                    from: from.toISOString(),
                    to: to.toISOString(),
                  });
                  return `/traces?${qp.toString()}`;
                };
                const fmtBucketLabel = (iso: string) => {
                  const d = new Date(iso);
                  return d.toLocaleString('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                };

                // Average baseline from comparison window — represents "normal"
                // behavior. Buckets are scored by absolute distance from baseline
                // (signed so we can show whether they pushed the metric up/down).
                //
                // When `includeTools` is OFF, we use the RPC's `*_no_tools`
                // percentiles and `non_tool_errors` counts so the contributors
                // ranking reflects only non-tool failures. Falls back gracefully
                // for clients connected to an older RPC that doesn't expose them.
                const cmpBuckets = compareSummary.timeseries ?? [];

                type Contributor = {
                  key: string;
                  label: string;
                  detail: string;
                  delta: number;
                  deltaLabel: string;
                  href: string;
                  worse: boolean;
                };

                type SectionDef = {
                  title: string;
                  kpi: string;
                  rows: Contributor[];
                  empty: string;
                };

                // Encapsulates the per-mode ranking so we can run it twice for the
                // side-by-side compare view without duplicating logic.
                const buildSectionsForMode = (includeTools: boolean): SectionDef[] => {
                  const pickP95 = (b: (typeof cmpBuckets)[number]): number =>
                    includeTools ? b.p95_ms : (b.p95_ms_no_tools ?? b.p95_ms);
                  const pickErrors = (b: (typeof cmpBuckets)[number]): number =>
                    includeTools ? b.errors : (b.non_tool_errors ?? b.errors);

                  const baselineP95 = cmpBuckets.length
                    ? cmpBuckets.reduce((s, b) => s + pickP95(b), 0) / cmpBuckets.length
                    : 0;
                  const baselineErrors = cmpBuckets.length
                    ? cmpBuckets.reduce((s, b) => s + pickErrors(b), 0) / cmpBuckets.length
                    : 0;

                  const topLatency: Contributor[] = [...buckets]
                    .map((b) => {
                      const p95 = pickP95(b);
                      return { bucket: b, p95, delta: p95 - baselineP95 };
                    })
                    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
                    .slice(0, 3)
                    .map((row) => ({
                      key: row.bucket.bucket_hour,
                      label: fmtBucketLabel(row.bucket.bucket_hour),
                      detail:
                        `P95 ${row.p95}ms · ${row.bucket.total} traces` +
                        (includeTools ? '' : ' · sem tools'),
                      delta: row.delta,
                      deltaLabel: `${row.delta > 0 ? '+' : ''}${Math.round(row.delta)}ms vs baseline`,
                      href: bucketHref(row.bucket.bucket_hour),
                      worse: row.delta > 0,
                    }));

                  const topErrors: Contributor[] = [...buckets]
                    .map((b) => {
                      const errs = pickErrors(b);
                      return { bucket: b, errs, delta: errs - baselineErrors };
                    })
                    .filter((row) => row.errs > 0)
                    .sort((a, b) => b.delta - a.delta)
                    .slice(0, 3)
                    .map((row) => ({
                      key: row.bucket.bucket_hour,
                      label: fmtBucketLabel(row.bucket.bucket_hour),
                      detail: `${row.errs} ${includeTools ? 'erros' : 'erros (não-tool)'} em ${row.bucket.total} traces`,
                      delta: row.delta,
                      deltaLabel: `${row.delta > 0 ? '+' : ''}${row.delta.toFixed(1)} vs média`,
                      href: bucketHref(row.bucket.bucket_hour),
                      worse: row.delta > 0,
                    }));

                  const topAgents: Contributor[] = (summary.top_agents ?? [])
                    .slice(0, 3)
                    .map((a) => {
                      const errCount = includeTools ? a.errors : (a.non_tool_errors ?? a.errors);
                      return {
                        key: a.agent_id,
                        label: a.agent_name,
                        detail: `${a.traces} traces · ${errCount} ${includeTools ? 'erros' : 'erros (não-tool)'} · ${(a.success_rate ?? 100).toFixed(1)}% sucesso`,
                        delta: a.p95_ms,
                        deltaLabel: `P95 ${a.p95_ms}ms`,
                        href: `/agents/${a.agent_id}/traces`,
                        worse: a.p95_ms > SLO_TARGETS.p95LatencyMs,
                      };
                    });

                  return [
                    {
                      title: 'Latência (P95)',
                      kpi: 'P95',
                      rows: topLatency,
                      empty: 'Sem buckets com latência registrada.',
                    },
                    {
                      title: 'Erros',
                      kpi: 'erros',
                      rows: topErrors,
                      empty: 'Nenhum bucket com erros nesta janela.',
                    },
                    {
                      title: 'Agentes',
                      kpi: 'agentes',
                      rows: topAgents,
                      empty: 'Nenhum agente com tráfego nesta janela.',
                    },
                  ];
                };

                const sections = buildSectionsForMode(includeToolFailures);
                const sectionsCompare = compareToolModes
                  ? buildSectionsForMode(!includeToolFailures)
                  : null;

                // Build absolute-URL sections for the PDF (relative `/traces?...`
                // links would be unusable outside the app).
                const origin = typeof window !== 'undefined' ? window.location.origin : '';
                const buildPdfSections = (): DrilldownSection[] =>
                  sections.map((s) => ({
                    title: s.title,
                    kpi: s.kpi,
                    empty: s.empty,
                    rows: s.rows.map((r, idx) => ({
                      rank: idx + 1,
                      label: r.label,
                      detail: r.detail,
                      deltaLabel: r.deltaLabel,
                      href: r.href.startsWith('http') ? r.href : `${origin}${r.href}`,
                      worse: r.worse,
                    })),
                  }));

                const handleExportPdf = () => {
                  try {
                    const scopedAgent = selectedAgentId
                      ? summary.top_agents.find((a) => a.agent_id === selectedAgentId)
                      : null;

                    // Snapshot of the tool-failures toggle + totals across the
                    // currently filtered drill-down window. Sums use the same
                    // bucket source as the on-screen sections so the numbers in
                    // the PDF match what the reviewer is looking at.
                    const totalTraces = buckets.reduce((s, b) => s + (b.total ?? 0), 0);
                    const totalErrors = buckets.reduce((s, b) => s + (b.errors ?? 0), 0);
                    const nonToolErrors = buckets.reduce(
                      (s, b) => s + (b.non_tool_errors ?? b.errors ?? 0),
                      0,
                    );
                    const p95Ms = buckets.length
                      ? buckets.reduce((s, b) => s + (b.p95_ms ?? 0), 0) / buckets.length
                      : 0;
                    const p95MsNoTools = buckets.length
                      ? buckets.reduce((s, b) => s + (b.p95_ms_no_tools ?? b.p95_ms ?? 0), 0) /
                        buckets.length
                      : 0;

                    exportDrilldownPdf({
                      windowLabel: windowLabel(windowHours),
                      compareLabel: windowLabel(compareHours),
                      windowName: sanitizeWindowName(windowName) || undefined,
                      scopeLabel: scopedAgent?.agent_name,
                      generatedAt: new Date(),
                      sections: buildPdfSections(),
                      dashboardUrl: typeof window !== 'undefined' ? window.location.href : '',
                      toolFailures: {
                        includeToolFailures,
                        totalTraces,
                        totalErrors,
                        nonToolErrors,
                        p95Ms,
                        p95MsNoTools,
                      },
                    });
                    toast.success('PDF do drill-down exportado');
                  } catch (err) {
                    logger.error('exportDrilldownPdf failed', { err });
                    toast.error('Não foi possível gerar o PDF');
                  }
                };

                const totalRows = sections.reduce((acc, s) => acc + s.rows.length, 0);

                return (
                  <Card>
                    <CardHeader>
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1.5">
                          <CardTitle className="flex items-center gap-2">
                            <TrendingUp className="h-4 w-4 text-primary" />
                            Drill-down do delta
                          </CardTitle>
                          <CardDescription>
                            Top 3 contribuintes para cada KPI vs. baseline de{' '}
                            {windowLabel(compareHours)}. Clique em um item para abrir os traces
                            relacionados.
                          </CardDescription>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {/* Tool failures toggle — recomputes percentiles & error counts
                          from the RPC's *_no_tools / non_tool_errors fields when off.
                          Persisted in the URL as `?tools=0` so shared links keep
                          the same view. */}
                          <Popover>
                            <PopoverTrigger asChild>
                              <button
                                type="button"
                                aria-label="Sobre tool failures e percentis"
                                className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-border/50 bg-background text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-colors focus-ring"
                              >
                                <Info className="h-3.5 w-3.5" />
                              </button>
                            </PopoverTrigger>
                            <PopoverContent
                              align="end"
                              className="w-80 text-meta leading-relaxed space-y-3"
                            >
                              <div className="space-y-1">
                                <p className="text-body-sm font-semibold text-foreground">
                                  O que conta como tool failure?
                                </p>
                                <p className="text-muted-foreground">
                                  Traces de erro originados em{' '}
                                  <span className="font-medium text-foreground">
                                    chamadas de ferramenta
                                  </span>{' '}
                                  (eventos com prefixo{' '}
                                  <code className="px-1 py-0.5 rounded bg-muted text-foreground/90 font-mono text-meta">
                                    tool.*
                                  </code>{' '}
                                  ou{' '}
                                  <code className="px-1 py-0.5 rounded bg-muted text-foreground/90 font-mono text-meta">
                                    metadata.tool
                                  </code>{' '}
                                  presente). São falhas de integração externa — não erros do agente
                                  em si.
                                </p>
                              </div>

                              <div className="space-y-1.5 pt-2 border-t border-border/40">
                                <p className="text-body-sm font-semibold text-foreground">
                                  Como o toggle muda os percentis
                                </p>
                                <ul className="space-y-1 text-muted-foreground">
                                  <li className="flex gap-2">
                                    <span className="text-primary shrink-0" aria-hidden>
                                      •
                                    </span>
                                    <span>
                                      <span className="font-medium text-foreground">
                                        Com tool failures
                                      </span>{' '}
                                      (padrão): p50/p95/p99 incluem todas as chamadas, e o ranking
                                      conta cada erro.
                                    </span>
                                  </li>
                                  <li className="flex gap-2">
                                    <span className="text-primary shrink-0" aria-hidden>
                                      •
                                    </span>
                                    <span>
                                      <span className="font-medium text-foreground">
                                        Sem tool failures
                                      </span>
                                      : os percentis são recalculados a partir dos campos{' '}
                                      <code className="px-1 py-0.5 rounded bg-muted font-mono text-meta">
                                        *_no_tools
                                      </code>{' '}
                                      da RPC, e o ranking usa{' '}
                                      <code className="px-1 py-0.5 rounded bg-muted font-mono text-meta">
                                        non_tool_errors
                                      </code>
                                      . Útil para isolar regressões do próprio agente.
                                    </span>
                                  </li>
                                </ul>
                              </div>

                              <p className="text-meta text-muted-foreground/80 pt-2 border-t border-border/40">
                                A escolha é persistida na URL (
                                <code className="font-mono">?tools=0</code>) — links compartilhados
                                preservam a visão.
                              </p>
                            </PopoverContent>
                          </Popover>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={includeToolFailures}
                            onClick={() => {
                              setIncludeToolFailures((v) => {
                                const next = !v;
                                toast.success(
                                  next
                                    ? 'Tool failures incluídos no drill-down'
                                    : 'Tool failures excluídos — usando percentis e erros não-tool',
                                );
                                return next;
                              });
                            }}
                            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-meta font-medium transition-colors focus-ring ${
                              includeToolFailures
                                ? 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15'
                                : 'border-border/50 bg-background text-muted-foreground hover:bg-secondary/50'
                            }`}
                            title={
                              includeToolFailures
                                ? 'Tool failures contam como erros / latência. Clique para excluir.'
                                : 'Tool failures excluídos do cálculo. Clique para incluir.'
                            }
                          >
                            <Wrench className="h-3.5 w-3.5" />
                            {includeToolFailures ? 'Com tool failures' : 'Sem tool failures'}
                          </button>

                          {/* Side-by-side compare: renders the drill-down twice
                          (Com vs Sem tool failures) so reviewers can spot the
                          deltas in top contributors at a glance. */}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={compareToolModes}
                            onClick={() => {
                              setCompareToolModes((v) => {
                                const next = !v;
                                toast.success(
                                  next
                                    ? 'Comparando lado a lado: com vs sem tool failures'
                                    : 'Comparação lado a lado desativada',
                                );
                                return next;
                              });
                            }}
                            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-meta font-medium transition-colors focus-ring ${
                              compareToolModes
                                ? 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15'
                                : 'border-border/50 bg-background text-muted-foreground hover:bg-secondary/50'
                            }`}
                            title={
                              compareToolModes
                                ? 'Comparação lado a lado ativa. Clique para desativar.'
                                : 'Comparar lado a lado os top contribuintes com e sem tool failures.'
                            }
                          >
                            <Columns2 className="h-3.5 w-3.5" />
                            {compareToolModes ? 'Comparando' : 'Comparar'}
                          </button>

                          <DrilldownAuditPanel entries={auditEntries} onClear={clearAudit} />

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleExportPdf}
                            disabled={totalRows === 0}
                            className="gap-1.5"
                            title={
                              totalRows === 0
                                ? 'Sem contribuintes para exportar'
                                : 'Exportar relatório PDF com top 3 por KPI'
                            }
                          >
                            <Download className="h-3.5 w-3.5" />
                            Exportar PDF
                          </Button>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {compareToolModes && sectionsCompare && (
                        <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-meta">
                          <Columns2 className="h-3.5 w-3.5 text-primary" />
                          <span className="text-foreground font-medium">
                            Modo de comparação ativo:
                          </span>
                          <span className="text-muted-foreground">
                            coluna esquerda mostra{' '}
                            <strong className="text-foreground">
                              {includeToolFailures ? 'Com' : 'Sem'} tool failures
                            </strong>{' '}
                            , coluna direita mostra{' '}
                            <strong className="text-foreground">
                              {includeToolFailures ? 'Sem' : 'Com'} tool failures
                            </strong>
                            . Itens marcados como <span className="text-nexus-amber">novo</span>{' '}
                            aparecem só em um dos lados; <span className="text-primary">↑/↓</span>{' '}
                            indicam mudança de posição no ranking.
                          </span>
                        </div>
                      )}

                      {(() => {
                        // Render helper: a single contributor row, optionally
                        // annotated with rank/presence diff badges when comparing.
                        const renderRow = (
                          row: (typeof sections)[number]['rows'][number],
                          idx: number,
                          diff?: { rankDelta: number | null; isNew: boolean },
                        ) => (
                          <li key={row.key}>
                            <Link
                              to={row.href}
                              className="flex items-start gap-2 p-2 rounded-md border border-border/40 bg-secondary/20 hover:bg-secondary/50 hover:border-primary/40 transition-colors group focus-ring"
                              title={`Abrir traces: ${row.label}`}
                            >
                              <span className="text-meta font-bold text-muted-foreground tabular-nums w-4 mt-0.5">
                                #{idx + 1}
                              </span>
                              <span className="flex-1 min-w-0">
                                <span className="flex items-center gap-1.5">
                                  <span className="block text-meta font-medium text-foreground truncate group-hover:text-primary">
                                    {row.label}
                                  </span>
                                  {diff?.isNew && (
                                    <Badge
                                      variant="outline"
                                      className="text-[9px] px-1 py-0 h-4 border-nexus-amber/40 text-nexus-amber shrink-0"
                                    >
                                      novo
                                    </Badge>
                                  )}
                                  {diff &&
                                    !diff.isNew &&
                                    diff.rankDelta !== null &&
                                    diff.rankDelta !== 0 && (
                                      <span
                                        className={`text-meta font-mono shrink-0 ${
                                          diff.rankDelta < 0
                                            ? 'text-destructive'
                                            : 'text-nexus-emerald'
                                        }`}
                                        title={
                                          diff.rankDelta < 0
                                            ? `Subiu ${Math.abs(diff.rankDelta)} posição(ões) no ranking — pior contribuinte agora`
                                            : `Caiu ${diff.rankDelta} posição(ões) no ranking`
                                        }
                                      >
                                        {diff.rankDelta < 0
                                          ? `↑${Math.abs(diff.rankDelta)}`
                                          : `↓${diff.rankDelta}`}
                                      </span>
                                    )}
                                </span>
                                <span className="block text-meta text-muted-foreground truncate">
                                  {row.detail}
                                </span>
                                <span
                                  className={`block text-meta font-mono font-semibold mt-0.5 ${
                                    row.worse ? 'text-destructive' : 'text-nexus-emerald'
                                  }`}
                                >
                                  {row.deltaLabel}
                                </span>
                              </span>
                            </Link>
                          </li>
                        );

                        // Compute rank/presence diffs between left (current mode)
                        // and right (opposite mode) for each KPI section.
                        const computeDiffs = (
                          left: (typeof sections)[number]['rows'],
                          right: (typeof sections)[number]['rows'],
                        ) => {
                          const leftKeys = new Map(left.map((r, i) => [r.key, i]));
                          const rightKeys = new Map(right.map((r, i) => [r.key, i]));
                          const leftDiffs = left.map((r, i) => {
                            const otherIdx = rightKeys.get(r.key);
                            if (otherIdx === undefined) return { rankDelta: null, isNew: true };
                            return { rankDelta: i - otherIdx, isNew: false };
                          });
                          const rightDiffs = right.map((r, i) => {
                            const otherIdx = leftKeys.get(r.key);
                            if (otherIdx === undefined) return { rankDelta: null, isNew: true };
                            return { rankDelta: i - otherIdx, isNew: false };
                          });
                          return { leftDiffs, rightDiffs };
                        };

                        if (!compareToolModes || !sectionsCompare) {
                          return (
                            <div className="grid gap-4 md:grid-cols-3">
                              {sections.map((section) => (
                                <div key={section.title} className="space-y-2">
                                  <div className="flex items-center justify-between">
                                    <h4 className="text-meta font-semibold uppercase text-muted-foreground tracking-wide">
                                      {section.title}
                                    </h4>
                                    <Badge variant="outline" className="text-meta">
                                      {section.kpi}
                                    </Badge>
                                  </div>
                                  {section.rows.length === 0 ? (
                                    <p className="text-meta text-muted-foreground italic py-3">
                                      {section.empty}
                                    </p>
                                  ) : (
                                    <ul className="space-y-1.5">
                                      {section.rows.map((row, idx) => renderRow(row, idx))}
                                    </ul>
                                  )}
                                </div>
                              ))}
                            </div>
                          );
                        }

                        // Compare mode: stack the 3 KPIs vertically; each KPI row
                        // is split into 2 columns (left = current mode, right =
                        // opposite). Side-by-side keeps deltas visually adjacent.
                        const leftLabel = includeToolFailures
                          ? 'Com tool failures'
                          : 'Sem tool failures';
                        const rightLabel = includeToolFailures
                          ? 'Sem tool failures'
                          : 'Com tool failures';

                        return (
                          <div className="space-y-5">
                            {sections.map((section, sIdx) => {
                              const compareSection = sectionsCompare[sIdx];
                              const { leftDiffs, rightDiffs } = computeDiffs(
                                section.rows,
                                compareSection.rows,
                              );
                              return (
                                <div key={section.title} className="space-y-2">
                                  <div className="flex items-center justify-between">
                                    <h4 className="text-meta font-semibold uppercase text-muted-foreground tracking-wide">
                                      {section.title}
                                    </h4>
                                    <Badge variant="outline" className="text-meta">
                                      {section.kpi}
                                    </Badge>
                                  </div>
                                  <div className="grid gap-3 md:grid-cols-2">
                                    <div className="space-y-1.5 rounded-md border border-primary/20 bg-primary/[0.03] p-2">
                                      <p className="text-meta font-semibold uppercase tracking-wide text-primary/80">
                                        {leftLabel}
                                      </p>
                                      {section.rows.length === 0 ? (
                                        <p className="text-meta text-muted-foreground italic py-2">
                                          {section.empty}
                                        </p>
                                      ) : (
                                        <ul className="space-y-1.5">
                                          {section.rows.map((row, idx) =>
                                            renderRow(row, idx, leftDiffs[idx]),
                                          )}
                                        </ul>
                                      )}
                                    </div>
                                    <div className="space-y-1.5 rounded-md border border-border/50 bg-secondary/10 p-2">
                                      <p className="text-meta font-semibold uppercase tracking-wide text-muted-foreground">
                                        {rightLabel}
                                      </p>
                                      {compareSection.rows.length === 0 ? (
                                        <p className="text-meta text-muted-foreground italic py-2">
                                          {compareSection.empty}
                                        </p>
                                      ) : (
                                        <ul className="space-y-1.5">
                                          {compareSection.rows.map((row, idx) =>
                                            renderRow(row, idx, rightDiffs[idx]),
                                          )}
                                        </ul>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </CardContent>
                  </Card>
                );
              })()}

            {(() => {
              const buckets = summary.timeseries ?? [];
              // RPC buckets are hourly; expected = window hours.
              const expectedBuckets = Math.max(1, windowHours);
              const bucketsWithData = buckets.filter((b) => (b.total ?? 0) > 0).length;
              const coveragePct = Math.min(100, (bucketsWithData / expectedBuckets) * 100);
              const missingBuckets = Math.max(0, expectedBuckets - bucketsWithData);
              const tracesPerHour = summary.total_traces / expectedBuckets;
              const coverageStatus: SLOStatus =
                coveragePct >= 90 ? 'healthy' : coveragePct >= 60 ? 'warning' : 'breached';
              const coverageColor =
                coverageStatus === 'healthy'
                  ? 'bg-nexus-emerald'
                  : coverageStatus === 'warning'
                    ? 'bg-nexus-amber'
                    : 'bg-destructive';
              return (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Activity className="h-4 w-4 text-primary" />
                      Cobertura dos dados
                    </CardTitle>
                    <CardDescription>
                      Quantos traces e qual fração do período de {windowLabel(windowHours)} foi
                      efetivamente usada no cálculo. Lacunas indicam dados faltantes — as métricas
                      podem estar enviesadas.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 md:grid-cols-4">
                      <div className="rounded-lg border border-border/40 p-3">
                        <p className="text-meta uppercase text-muted-foreground tracking-wide">
                          Traces analisados
                        </p>
                        <p className="text-2xl font-bold tabular-nums mt-1">
                          {summary.total_traces.toLocaleString('pt-BR')}
                        </p>
                        <p className="text-meta text-muted-foreground mt-0.5">
                          ~{tracesPerHour.toFixed(tracesPerHour < 10 ? 1 : 0)}/h em média
                        </p>
                      </div>
                      <div className="rounded-lg border border-border/40 p-3">
                        <p className="text-meta uppercase text-muted-foreground tracking-wide">
                          Cobertura temporal
                        </p>
                        <p
                          className={`text-2xl font-bold tabular-nums mt-1 ${statusColor[coverageStatus]}`}
                        >
                          {coveragePct.toFixed(1)}%
                        </p>
                        <p className="text-meta text-muted-foreground mt-0.5">
                          {bucketsWithData}/{expectedBuckets} janelas horárias com dados
                        </p>
                      </div>
                      <div className="rounded-lg border border-border/40 p-3">
                        <p className="text-meta uppercase text-muted-foreground tracking-wide">
                          Lacunas
                        </p>
                        <p className="text-2xl font-bold tabular-nums mt-1">{missingBuckets}</p>
                        <p className="text-meta text-muted-foreground mt-0.5">
                          {missingBuckets === 0
                            ? 'sem horas vazias'
                            : `hora${missingBuckets > 1 ? 's' : ''} sem traces`}
                        </p>
                      </div>
                      <div className="rounded-lg border border-border/40 p-3">
                        <p className="text-meta uppercase text-muted-foreground tracking-wide">
                          Confiança
                        </p>
                        <p className={`text-2xl font-bold mt-1 ${statusColor[coverageStatus]}`}>
                          {coverageStatus === 'healthy'
                            ? 'Alta'
                            : coverageStatus === 'warning'
                              ? 'Média'
                              : 'Baixa'}
                        </p>
                        <p className="text-meta text-muted-foreground mt-0.5">
                          baseada na cobertura
                        </p>
                      </div>
                    </div>

                    {/* Visual bar — proportion of buckets with data. */}
                    <div>
                      <div className="flex items-center justify-between text-meta text-muted-foreground mb-1">
                        <span>Janela de {windowLabel(windowHours)}</span>
                        <span className="font-mono tabular-nums">
                          {bucketsWithData} de {expectedBuckets} buckets
                        </span>
                      </div>
                      <div
                        className="h-2 w-full rounded-full bg-secondary/40 overflow-hidden"
                        role="progressbar"
                        aria-valuenow={Number(coveragePct.toFixed(1))}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label="Cobertura temporal dos dados"
                      >
                        <div
                          className={`h-full ${coverageColor} transition-all`}
                          style={{ width: `${coveragePct}%` }}
                        />
                      </div>
                    </div>

                    {missingBuckets > 0 && (
                      <div className="flex items-start gap-2 text-meta p-2.5 rounded-md bg-nexus-amber/10 border border-nexus-amber/20 text-nexus-amber">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>
                          {missingBuckets}{' '}
                          {missingBuckets > 1 ? 'horas não tiveram traces' : 'hora não teve traces'}{' '}
                          no período. Os percentis (P50/P95/P99) refletem apenas as{' '}
                          {bucketsWithData}{' '}
                          {bucketsWithData > 1 ? 'horas com atividade' : 'hora com atividade'} —
                          considere ampliar a janela ou verificar a ingestão se a lacuna for
                          inesperada.
                        </span>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })()}

            {compareSummary && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-primary" />
                    Comparação: {windowLabel(windowHours)} vs {windowLabel(compareHours)}
                  </CardTitle>
                  <CardDescription>
                    Lado a lado — latências, erros e violações entre as duas janelas.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-body-sm">
                      <thead className="text-meta uppercase text-muted-foreground border-b">
                        <tr>
                          <th className="text-left py-2 font-semibold">Métrica</th>
                          <th className="text-right py-2 font-semibold">
                            {windowLabel(windowHours)} (atual)
                          </th>
                          <th className="text-right py-2 font-semibold">
                            {windowLabel(compareHours)}
                          </th>
                          <th className="text-right py-2 font-semibold">Δ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(
                          [
                            {
                              label: 'P50 (latência)',
                              curr: summary.p50_latency_ms,
                              prev: compareSummary.p50_latency_ms,
                              suffix: 'ms',
                              lowerBetter: true,
                            },
                            {
                              label: 'P95 (latência)',
                              curr: summary.p95_latency_ms,
                              prev: compareSummary.p95_latency_ms,
                              suffix: 'ms',
                              lowerBetter: true,
                            },
                            {
                              label: 'P99 (latência)',
                              curr: summary.p99_latency_ms,
                              prev: compareSummary.p99_latency_ms,
                              suffix: 'ms',
                              lowerBetter: true,
                            },
                            {
                              label: 'Taxa de sucesso',
                              curr: summary.success_rate,
                              prev: compareSummary.success_rate,
                              suffix: '%',
                              lowerBetter: false,
                              decimals: 2,
                            },
                            {
                              label: 'Total de traces',
                              curr: summary.total_traces,
                              prev: compareSummary.total_traces,
                              suffix: '',
                              lowerBetter: false,
                            },
                            {
                              label: 'Erros',
                              curr: summary.error_count,
                              prev: compareSummary.error_count,
                              suffix: '',
                              lowerBetter: true,
                            },
                            {
                              label: `Violações (${[...failureModes].map((m) => FAILURE_MODE_META[m].label.toLowerCase()).join(' + ')})`,
                              curr: filteredViolations,
                              prev: filteredViolationsCompare,
                              suffix: '',
                              lowerBetter: true,
                            },
                            {
                              label: 'Custo total',
                              curr: summary.total_cost_usd,
                              prev: compareSummary.total_cost_usd,
                              suffix: '',
                              prefix: '$',
                              lowerBetter: true,
                              decimals: 4,
                            },
                            {
                              label: 'Tokens',
                              curr: summary.total_tokens,
                              prev: compareSummary.total_tokens,
                              suffix: '',
                              lowerBetter: true,
                            },
                          ] as Array<{
                            label: string;
                            curr: number;
                            prev: number;
                            suffix: string;
                            prefix?: string;
                            lowerBetter: boolean;
                            decimals?: number;
                          }>
                        ).map((row) => {
                          const fmt = (n: number) =>
                            `${row.prefix ?? ''}${row.decimals !== undefined ? n.toFixed(row.decimals) : n.toLocaleString('pt-BR')}${row.suffix}`;
                          const d = formatDelta(row.curr, row.prev, row.lowerBetter);
                          return (
                            <tr
                              key={row.label}
                              className="border-b last:border-b-0 hover:bg-secondary/30"
                            >
                              <td className="py-2.5 font-medium">{row.label}</td>
                              <td className="text-right tabular-nums font-semibold">
                                {fmt(row.curr)}
                              </td>
                              <td className="text-right tabular-nums text-muted-foreground">
                                {fmt(row.prev)}
                              </td>
                              <td
                                className={`text-right tabular-nums font-mono font-semibold ${d.className}`}
                              >
                                {d.arrow} {Math.abs(d.pct).toFixed(1)}%
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Breakdown por modo de falha — sempre exibe os 3 modos lado a
              lado, independente do filtro ativo, para comparar como cada
              bucket de violação muda entre as duas janelas. */}
            {compareSummary && modeCountsCompare && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-nexus-amber" />
                    Violações por tipo
                  </CardTitle>
                  <CardDescription>
                    Quantos buckets de tempo dispararam cada modo de falha em cada janela. Um mesmo
                    bucket pode contar em mais de um tipo.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-body-sm">
                      <thead className="text-meta uppercase text-muted-foreground border-b">
                        <tr>
                          <th className="text-left py-2 font-semibold">Tipo</th>
                          <th className="text-right py-2 font-semibold">
                            {windowLabel(windowHours)} (atual)
                          </th>
                          <th className="text-right py-2 font-semibold">
                            {windowLabel(compareHours)}
                          </th>
                          <th className="text-right py-2 font-semibold">Δ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ALL_FAILURE_MODES.map((mode) => {
                          const meta = FAILURE_MODE_META[mode];
                          const curr = modeCountsCurrent[mode];
                          const prev = modeCountsCompare[mode];
                          const currPct =
                            totalBucketsCurrent > 0 ? (curr / totalBucketsCurrent) * 100 : 0;
                          const prevPct =
                            totalBucketsCompare > 0 ? (prev / totalBucketsCompare) * 100 : 0;
                          const d = formatDelta(curr, prev, true);
                          return (
                            <tr
                              key={mode}
                              className="border-b last:border-b-0 hover:bg-secondary/30"
                            >
                              <td className="py-2.5 font-medium">
                                <span className="inline-flex items-center gap-2">
                                  <span
                                    className={`inline-block h-2.5 w-2.5 rounded-full ${meta.swatchClass}`}
                                    aria-hidden="true"
                                  />
                                  <span title={meta.description}>{meta.label}</span>
                                </span>
                              </td>
                              <td className="text-right tabular-nums font-semibold">
                                {curr.toLocaleString('pt-BR')}
                                <span className="ml-1 text-meta font-normal text-muted-foreground">
                                  ({currPct.toFixed(1)}%)
                                </span>
                              </td>
                              <td className="text-right tabular-nums text-muted-foreground">
                                {prev.toLocaleString('pt-BR')}
                                <span className="ml-1 text-meta">({prevPct.toFixed(1)}%)</span>
                              </td>
                              <td
                                className={`text-right tabular-nums font-mono font-semibold ${d.className}`}
                              >
                                {d.arrow} {Math.abs(d.pct).toFixed(1)}%
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="text-meta text-muted-foreground border-t">
                        <tr>
                          <td className="pt-2" colSpan={4}>
                            Base: {totalBucketsCurrent} buckets na janela atual ·{' '}
                            {totalBucketsCompare} buckets na comparação. Percentuais relativos ao
                            total de buckets de cada janela.
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Insights detalhados — evidências numéricas com indicadores de
              tendência. Métricas derivadas (custo/req, tokens/req, taxa de
              erro normalizada) são calculadas client-side a partir dos
              agregados do RPC para evitar alterações de schema. */}
            {(() => {
              const cmp = compareSummary;
              const safeRate = (n: number, d: number) => (d > 0 ? n / d : 0);

              const costPerReq = safeRate(summary.total_cost_usd, summary.total_traces);
              const tokensPerReq = safeRate(summary.total_tokens, summary.total_traces);
              const errorRate = safeRate(summary.error_count, summary.total_traces) * 100;
              const tailSpread = summary.p99_latency_ms - summary.p95_latency_ms;

              const cmpCostPerReq = cmp
                ? safeRate(cmp.total_cost_usd, cmp.total_traces)
                : undefined;
              const cmpTokensPerReq = cmp
                ? safeRate(cmp.total_tokens, cmp.total_traces)
                : undefined;
              const cmpErrorRate = cmp
                ? safeRate(cmp.error_count, cmp.total_traces) * 100
                : undefined;
              const cmpTailSpread = cmp ? cmp.p99_latency_ms - cmp.p95_latency_ms : undefined;

              type Trend = ReturnType<typeof formatDelta>;
              const trend = (
                curr: number,
                prev: number | undefined,
                lowerIsBetter: boolean,
              ): Trend | null =>
                prev === undefined ? null : formatDelta(curr, prev, lowerIsBetter);

              const rows: Array<{
                label: string;
                value: string;
                prevValue?: string;
                prevLabel?: string;
                trend: Trend | null;
                hint: string;
              }> = [
                {
                  label: 'P99 (cauda extrema)',
                  value: `${summary.p99_latency_ms}ms`,
                  prevValue: cmp ? `${cmp.p99_latency_ms}ms` : undefined,
                  prevLabel: cmp ? `vs ${windowLabel(compareHours)}` : undefined,
                  trend: trend(summary.p99_latency_ms, cmp?.p99_latency_ms, true),
                  hint: 'Latência sentida pelos 1% piores casos. Spikes aqui indicam outliers críticos.',
                },
                {
                  label: 'Spread P95 → P99',
                  value: `${tailSpread}ms`,
                  prevValue: cmp ? `${cmpTailSpread}ms` : undefined,
                  prevLabel: cmp ? `vs ${windowLabel(compareHours)}` : undefined,
                  trend: trend(tailSpread, cmpTailSpread, true),
                  hint: 'Diferença entre P95 e P99. Spread grande = poucos requests dominam a cauda.',
                },
                {
                  label: 'Taxa de erro (level=error)',
                  value: `${errorRate.toFixed(2)}%`,
                  prevValue: cmpErrorRate !== undefined ? `${cmpErrorRate.toFixed(2)}%` : undefined,
                  prevLabel: cmp ? `vs ${windowLabel(compareHours)}` : undefined,
                  trend: trend(errorRate, cmpErrorRate, true),
                  hint: `${summary.error_count} de ${summary.total_traces.toLocaleString('pt-BR')} traces. Granularidade por nível (warn/critical/tool) requer extensão do RPC.`,
                },
                {
                  label: 'Custo médio por requisição',
                  value: `$${costPerReq.toFixed(6)}`,
                  prevValue:
                    cmpCostPerReq !== undefined ? `$${cmpCostPerReq.toFixed(6)}` : undefined,
                  prevLabel: cmp ? `vs ${windowLabel(compareHours)}` : undefined,
                  trend: trend(costPerReq, cmpCostPerReq, true),
                  hint: `Total $${summary.total_cost_usd.toFixed(4)} ÷ ${summary.total_traces.toLocaleString('pt-BR')} traces.`,
                },
                {
                  label: 'Tokens médios por requisição',
                  value: tokensPerReq.toFixed(0),
                  prevValue: cmpTokensPerReq !== undefined ? cmpTokensPerReq.toFixed(0) : undefined,
                  prevLabel: cmp ? `vs ${windowLabel(compareHours)}` : undefined,
                  trend: trend(tokensPerReq, cmpTokensPerReq, true),
                  hint: `Total ${summary.total_tokens.toLocaleString('pt-BR')} tokens ÷ ${summary.total_traces.toLocaleString('pt-BR')} traces.`,
                },
                {
                  label: 'Taxa de sucesso',
                  value: `${summary.success_rate.toFixed(2)}%`,
                  prevValue: cmp ? `${cmp.success_rate.toFixed(2)}%` : undefined,
                  prevLabel: cmp ? `vs ${windowLabel(compareHours)}` : undefined,
                  trend: trend(summary.success_rate, cmp?.success_rate, false),
                  hint: `Alvo SLO ≥ ${SLO_TARGETS.successRatePct}%. Inverte a taxa de erro: 100 − error_rate.`,
                },
              ];

              return (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Activity className="h-4 w-4 text-primary" />
                      Insights detalhados — evidências numéricas
                    </CardTitle>
                    <CardDescription>
                      Métricas derivadas com{' '}
                      {cmp
                        ? `tendência vs. ${windowLabel(compareHours)}`
                        : 'valores atuais (ative comparação para ver tendências)'}
                      .
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                      {rows.map((row) => (
                        <div
                          key={row.label}
                          className="rounded-lg border border-border/40 bg-secondary/10 p-3 hover:bg-secondary/30 transition-colors"
                          title={row.hint}
                        >
                          <p className="text-meta uppercase text-muted-foreground tracking-wide">
                            {row.label}
                          </p>
                          <div className="flex items-baseline justify-between gap-2 mt-1">
                            <p className="text-xl font-bold tabular-nums">{row.value}</p>
                            {row.trend && (
                              <span
                                className={`text-meta font-mono font-semibold tabular-nums ${row.trend.className}`}
                                aria-label={`Variação de ${Math.abs(row.trend.pct).toFixed(1)} por cento`}
                              >
                                {row.trend.arrow} {Math.abs(row.trend.pct).toFixed(1)}%
                              </span>
                            )}
                          </div>
                          {row.prevValue && (
                            <p className="text-meta text-muted-foreground mt-1 font-mono">
                              {row.prevLabel}: <span className="tabular-nums">{row.prevValue}</span>
                            </p>
                          )}
                          <p className="text-meta text-muted-foreground/80 mt-2 leading-snug">
                            {row.hint}
                          </p>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              );
            })()}

            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader>
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <CardTitle>Latência ao longo do tempo</CardTitle>
                      <CardDescription>
                        P95 e P50 — linha pontilhada indica o alvo de {SLO_TARGETS.p95LatencyMs}ms.{' '}
                        <span className="font-medium text-foreground">
                          {filteredViolations} {filteredViolations === 1 ? 'violação' : 'violações'}
                        </span>{' '}
                        sob o filtro atual.
                      </CardDescription>
                    </div>
                  </div>
                  {/* Failure-mode filters: choose which signals count as a
                    violation in the timeline + comparison table. */}
                  <div className="flex items-center gap-2 flex-wrap pt-2">
                    <span className="text-meta uppercase text-muted-foreground tracking-wide">
                      Tipos de falha:
                    </span>
                    {ALL_FAILURE_MODES.map((mode) => {
                      const active = failureModes.has(mode);
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => toggleFailureMode(mode)}
                          title={FAILURE_MODE_META[mode].description}
                          aria-pressed={active}
                          className={`px-2.5 py-1 text-meta rounded-full border transition-colors focus-ring ${
                            active
                              ? 'bg-primary/15 border-primary/40 text-primary font-medium'
                              : 'bg-secondary/30 border-border text-muted-foreground hover:bg-secondary/60'
                          }`}
                        >
                          {FAILURE_MODE_META[mode].label}
                        </button>
                      );
                    })}
                    {/* Falhas por ferramenta: agora vem medida de verdade
                      (`get_tool_failure_summary` sobre `agent_traces.event =
                      'tool.call'`). Sem instrumentacao na janela mostramos isso
                      em vez de esconder o numero. */}
                    <span
                      title={
                        toolFailures?.disponivel
                          ? `Top ferramentas com falha: ${
                              toolFailures.por_ferramenta
                                .filter((t) => t.falhas > 0)
                                .slice(0, 3)
                                .map((t) => `${t.tool_name} ${t.falhas}/${t.chamadas}`)
                                .join(', ') || 'nenhuma falha registrada'
                            }`
                          : 'Nenhuma chamada de ferramenta instrumentada nesta janela.'
                      }
                      className={`px-2.5 py-1 text-meta rounded-full border ${
                        toolFailures?.disponivel && toolFailures.falhas > 0
                          ? 'border-destructive/40 bg-destructive/10 text-destructive font-medium'
                          : 'border-border bg-secondary/30 text-muted-foreground'
                      }`}
                    >
                      {toolFailures?.disponivel
                        ? `Tool failures · ${toolFailures.falhas}/${toolFailures.chamadas} (${toolFailures.taxa_erro_pct}%)`
                        : 'Tool failures · sem instrumentação na janela'}
                    </span>
                    {/* Reset — só aparece quando algo está fora do default
                      (todos os modos ativos), evitando ruído visual quando
                      já está no estado padrão. */}
                    {failureModes.size !== ALL_FAILURE_MODES.length && (
                      <button
                        type="button"
                        onClick={() => {
                          setFailureModes(new Set(ALL_FAILURE_MODES));
                          toast.success('Filtros de falha resetados');
                        }}
                        title="Voltar para todos os tipos de falha selecionados"
                        className="ml-auto px-2.5 py-1 text-meta rounded-full border border-border bg-secondary/30 text-muted-foreground hover:bg-secondary/60 hover:text-foreground transition-colors focus-ring"
                      >
                        Resetar filtros
                      </button>
                    )}
                  </div>
                  {/* Data-fidelity disclosure — explica que parte das classificações
                    é aproximada a partir do P95 agregado por bucket (não temos
                    granularidade por trace ainda) e quais modos são exatos.
                    Em <details> para não poluir o cabeçalho. */}
                  <details className="mt-3 text-meta rounded-md border border-nexus-amber/30 bg-nexus-amber/5 group">
                    <summary className="flex items-center gap-2 px-3 py-2 cursor-pointer list-none [&::-webkit-details-marker]:hidden focus-ring rounded-md">
                      <AlertTriangle className="h-3.5 w-3.5 text-nexus-amber shrink-0" />
                      <span className="font-medium text-foreground">
                        Limitações de fidelidade dos filtros
                      </span>
                      <span className="ml-auto text-muted-foreground transition-transform group-open:rotate-180">
                        ▾
                      </span>
                    </summary>
                    <div className="px-3 pb-3 pt-1 space-y-2 text-muted-foreground border-t border-nexus-amber/20">
                      <p>
                        Os tipos de falha são derivados dos agregados por hora retornados pelo RPC{' '}
                        <code className="text-foreground font-mono text-meta bg-secondary/50 px-1 rounded">
                          get_slo_summary
                        </code>{' '}
                        — não há granularidade por trace individual.
                      </p>
                      <ul className="space-y-1.5 pl-1">
                        <li className="flex items-start gap-2">
                          <span
                            className={`inline-block h-2 w-2 rounded-full mt-1 shrink-0 ${FAILURE_MODE_META.error.swatchClass}`}
                            aria-hidden="true"
                          />
                          <span>
                            <span className="font-medium text-foreground">Erros</span> — exato.
                            Conta buckets com pelo menos 1 trace{' '}
                            <code className="text-foreground font-mono text-meta bg-secondary/50 px-1 rounded">
                              level=error
                            </code>
                            .
                          </span>
                        </li>
                        <li className="flex items-start gap-2">
                          <span
                            className={`inline-block h-2 w-2 rounded-full mt-1 shrink-0 ${FAILURE_MODE_META.critical.swatchClass}`}
                            aria-hidden="true"
                          />
                          <span>
                            <span className="font-medium text-foreground">Crítico</span> —
                            aproximado: P95 do bucket {'>'} alvo P99 ({SLO_TARGETS.p99LatencyMs}ms).
                            Não distingue outliers individuais dentro do bucket.
                          </span>
                        </li>
                        <li className="flex items-start gap-2">
                          <span
                            className={`inline-block h-2 w-2 rounded-full mt-1 shrink-0 ${FAILURE_MODE_META.latency.swatchClass}`}
                            aria-hidden="true"
                          />
                          <span>
                            <span className="font-medium text-foreground">Latência</span> —
                            aproximado: P95 do bucket {'>'} alvo P95 ({SLO_TARGETS.p95LatencyMs}ms).
                            Reflete a hora inteira, não cada chamada.
                          </span>
                        </li>
                        <li className="flex items-start gap-2">
                          <span
                            className={`inline-block h-2 w-2 rounded-full mt-1 shrink-0 ${FAILURE_MODE_META.tool.swatchClass}`}
                            aria-hidden="true"
                          />
                          <span>
                            <span className="font-medium text-foreground">
                              Falhas de ferramenta
                            </span>{' '}
                            — exato. Conta buckets com pelo menos 1 trace{' '}
                            <code className="text-foreground font-mono text-meta bg-secondary/50 px-1 rounded">
                              level=error
                            </code>{' '}
                            em chamada de ferramenta (
                            <code className="text-foreground font-mono text-meta bg-secondary/50 px-1 rounded">
                              event=tool.call
                            </code>
                            ).
                          </span>
                        </li>
                      </ul>
                      <p className="pt-1 border-t border-nexus-amber/20">
                        Para investigação trace-a-trace, use a página{' '}
                        <Link
                          to="/agents/traces"
                          className="text-primary hover:underline font-medium"
                        >
                          Traces
                        </Link>{' '}
                        com filtro por{' '}
                        <code className="text-foreground font-mono text-meta bg-secondary/50 px-1 rounded">
                          level
                        </code>{' '}
                        e janela equivalente.
                      </p>
                    </div>
                  </details>
                </CardHeader>
                <CardContent>
                  {/* SLO por edge function: so aparece quando existe invocacao
                    instrumentada na janela, para nao poluir a tela em ambientes
                    sem telemetria. */}
                  {edgeSlo?.disponivel && (
                    <div className="mb-3 rounded-md border border-border bg-secondary/20 px-3 py-2 text-meta">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-foreground">
                          Edge functions · {edgeSlo.invocacoes} invocações /{' '}
                          {edgeSlo.taxa_erro_pct}% erro
                        </span>
                        <span className="text-muted-foreground">
                          p95 por função abaixo
                        </span>
                      </div>
                      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                        {edgeSlo.por_funcao.slice(0, 6).map((f) => (
                          <li key={f.function_name} className="text-muted-foreground">
                            <span className="font-mono text-foreground">{f.function_name}</span>{' '}
                            {f.invocacoes}× · {f.taxa_erro_pct}% erro · p95 {f.p95_ms}ms
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {chartData.length === 0 ? (
                    <div className="h-64 flex items-center justify-center text-body-sm text-muted-foreground">
                      Sem dados temporais para esta janela
                    </div>
                  ) : (
                    <>
                      <LightAreaChart
                        data={chartData}
                        xKey="time"
                        height={280}
                        yFormatter={(v) => `${v}ms`}
                        tooltipFormatter={(v, name) => `${v}ms (${name})`}
                        tooltipTitle={(d) => {
                          const iso = d._bucket_hour as string | undefined;
                          if (!iso) return undefined;
                          return new Date(iso).toLocaleString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          });
                        }}
                        tooltipExtras={(d) => {
                          const p95 = Number(d.p95) || 0;
                          const errors = Number(d._errors) || 0;
                          const total = Number(d._total) || 0;
                          // Evaluate ALL modes (independent of the active filter)
                          // so the tooltip explains the full classification.
                          const matched: FailureMode[] = [];
                          if (errors > 0) matched.push('error');
                          if (p95 > SLO_TARGETS.p99LatencyMs) matched.push('critical');
                          if (p95 > SLO_TARGETS.p95LatencyMs) matched.push('latency');
                          const matchedRows = matched.length
                            ? matched.map((m) => ({
                                color: FAILURE_MODE_META[m].cssVar,
                                label: FAILURE_MODE_META[m].label,
                                value: m === 'error' ? `${errors}/${total} traces` : `P95 ${p95}ms`,
                              }))
                            : [{ label: 'Nenhum modo disparado', value: '—' }];
                          return [
                            { title: 'Modos disparados', rows: matchedRows },
                            {
                              title: 'Limiares avaliados',
                              rows: [
                                {
                                  color: FAILURE_MODE_META.latency.cssVar,
                                  label: 'Alvo P95',
                                  value: `${SLO_TARGETS.p95LatencyMs}ms`,
                                },
                                {
                                  color: FAILURE_MODE_META.critical.cssVar,
                                  label: 'Alvo P99 (crítico)',
                                  value: `${SLO_TARGETS.p99LatencyMs}ms`,
                                },
                                {
                                  color: FAILURE_MODE_META.error.cssVar,
                                  label: 'Erros no bucket',
                                  value: errors > 0 ? `> 0 (${errors})` : '0',
                                },
                              ],
                            },
                          ];
                        }}
                        showLegend
                        series={[
                          {
                            dataKey: 'p95',
                            name: 'P95',
                            stroke: 'hsl(var(--primary))',
                            strokeWidth: 2,
                          },
                          {
                            dataKey: 'p50',
                            name: 'P50',
                            stroke: 'hsl(var(--muted-foreground))',
                            fill: 'transparent',
                            strokeWidth: 1.5,
                          },
                          {
                            dataKey: 'target',
                            name: `Alvo ${SLO_TARGETS.p95LatencyMs}ms`,
                            stroke: 'hsl(var(--destructive))',
                            fill: 'transparent',
                            strokeWidth: 1,
                          },
                        ]}
                      />

                      {/* Violation strip — one cell per timeline bucket. Color
                        signals which failure mode(s) matched. When multiple
                        modes match the same bucket, the cell is split into
                        equal-width vertical bands so all modes are visible.
                        Hover reveals the bucket time + matched modes. */}
                      <div className="mt-4 space-y-2">
                        <div className="flex items-center justify-between gap-4 flex-wrap">
                          <span className="text-meta uppercase tracking-wide text-muted-foreground">
                            Violações por bucket
                          </span>
                          <div
                            className="flex items-center gap-3 flex-wrap"
                            role="group"
                            aria-label="Legenda clicável das cores das violações — clique para alternar o filtro"
                          >
                            {ALL_FAILURE_MODES.map((mode) => {
                              const meta = FAILURE_MODE_META[mode];
                              const enabled = failureModes.has(mode);
                              // Prevent disabling the last enabled mode (would empty the strip).
                              const isLastEnabled = enabled && failureModes.size === 1;
                              return (
                                <button
                                  key={mode}
                                  type="button"
                                  onClick={() => toggleFailureMode(mode)}
                                  disabled={isLastEnabled}
                                  aria-pressed={enabled}
                                  title={
                                    isLastEnabled
                                      ? 'Mantenha pelo menos um tipo selecionado'
                                      : `${meta.description} — clique para ${enabled ? 'ocultar' : 'mostrar'}`
                                  }
                                  className={`flex items-center gap-1.5 text-meta rounded-md px-1.5 py-0.5 border transition-colors focus-ring ${
                                    enabled
                                      ? 'text-foreground border-border bg-secondary/40 hover:bg-secondary/70'
                                      : 'text-muted-foreground/70 line-through border-transparent hover:bg-secondary/40 hover:text-muted-foreground'
                                  } ${isLastEnabled ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'}`}
                                >
                                  <span
                                    aria-hidden
                                    className={`h-2.5 w-2.5 rounded-sm ${meta.swatchClass} ${
                                      enabled ? '' : 'opacity-40'
                                    }`}
                                  />
                                  <span>{meta.label}</span>
                                </button>
                              );
                            })}
                            <div
                              title="Bucket sem violação sob o filtro atual"
                              className="flex items-center gap-1.5 text-meta text-muted-foreground"
                            >
                              <span
                                aria-hidden
                                className="h-2.5 w-2.5 rounded-sm bg-secondary border border-border"
                              />
                              <span>Sem violação</span>
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex w-full overflow-hidden rounded-md border border-border bg-secondary/40 h-5"
                          role="img"
                          aria-label={`Tira de violações: ${filteredViolations} de ${chartData.length} buckets afetados`}
                        >
                          {(summary?.timeseries ?? []).map((bucket, i) => {
                            const matched = classifyBucket(bucket);
                            const time = new Date(bucket.bucket_hour).toLocaleString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            });
                            const tooltip =
                              matched.length === 0
                                ? `${time} · sem violação`
                                : `${time} · ${matched.map((m) => FAILURE_MODE_META[m].label).join(' + ')}`;

                            // Single-mode (or zero-mode) cell — flat color.
                            if (matched.length <= 1) {
                              const bg =
                                matched.length === 0
                                  ? undefined
                                  : FAILURE_MODE_META[matched[0]].cssVar;
                              return (
                                <div
                                  key={bucket.bucket_hour + i}
                                  title={tooltip}
                                  className="flex-1 h-full transition-opacity hover:opacity-80 border-r border-background/40 last:border-r-0"
                                  style={bg ? { backgroundColor: bg } : undefined}
                                />
                              );
                            }

                            // Multi-mode cell — split into equal vertical bands
                            // so each matched mode is visually represented.
                            return (
                              <div
                                key={bucket.bucket_hour + i}
                                title={tooltip}
                                className="flex flex-1 h-full transition-opacity hover:opacity-80 border-r border-background/40 last:border-r-0"
                              >
                                {matched.map((m) => (
                                  <div
                                    key={m}
                                    className="flex-1 h-full"
                                    style={{ backgroundColor: FAILURE_MODE_META[m].cssVar }}
                                  />
                                ))}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Resumo</CardTitle>
                  <CardDescription>Janela: {summary.window_hours}h</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-body-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Total traces</span>
                    <span className="font-semibold tabular-nums">
                      {summary.total_traces.toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Erros</span>
                    <span className="font-semibold tabular-nums text-destructive">
                      {summary.error_count.toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">P50</span>
                    <span className="font-semibold tabular-nums">{summary.p50_latency_ms}ms</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Custo total</span>
                    <span className="font-semibold tabular-nums">
                      ${summary.total_cost_usd.toFixed(4)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Tokens</span>
                    <span className="font-semibold tabular-nums">
                      {summary.total_tokens.toLocaleString('pt-BR')}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Top 5 — Agentes com pior performance</CardTitle>
                <CardDescription>Ordenados por P95 (latência mais alta primeiro)</CardDescription>
              </CardHeader>
              <CardContent>
                {summary.top_agents.length === 0 ? (
                  <p className="text-body-sm text-muted-foreground py-8 text-center">
                    Nenhum agente com dados suficientes nesta janela.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-body-sm">
                      <thead className="text-meta uppercase text-muted-foreground border-b">
                        <tr>
                          <th className="text-left py-2 font-semibold">Agente</th>
                          <th className="text-right py-2 font-semibold">Traces</th>
                          <th className="text-right py-2 font-semibold">Erros</th>
                          <th className="text-right py-2 font-semibold">Sucesso</th>
                          <th className="text-right py-2 font-semibold">P95</th>
                          <th className="text-right py-2 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {summary.top_agents.map((a) => {
                          const s = latencyStatus(a.p95_ms, SLO_TARGETS.p95LatencyMs);
                          const isSelected = a.agent_id === selectedAgentId;
                          return (
                            <tr
                              key={a.agent_id}
                              onClick={() => setSelectedAgentId(isSelected ? '' : a.agent_id)}
                              className={`border-b last:border-b-0 cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-primary/10 hover:bg-primary/15'
                                  : 'hover:bg-secondary/30'
                              }`}
                              title={
                                isSelected
                                  ? 'Clique para remover seleção'
                                  : 'Clique para focar este agente (URL preserva o recorte)'
                              }
                              aria-selected={isSelected}
                            >
                              <td className="py-3 font-medium">
                                {isSelected && (
                                  <span className="mr-1.5 text-primary" aria-hidden>
                                    ●
                                  </span>
                                )}
                                {a.agent_name}
                              </td>
                              <td className="text-right tabular-nums">{a.traces}</td>
                              <td className="text-right tabular-nums text-destructive">
                                {a.errors}
                              </td>
                              <td className="text-right tabular-nums">
                                {(a.success_rate ?? 100).toFixed(1)}%
                              </td>
                              <td
                                className={`text-right tabular-nums font-semibold ${statusColor[s]}`}
                              >
                                {a.p95_ms}ms
                              </td>
                              <td className="text-right">
                                <StatusBadge status={s} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )
      )}
      {/* Internal debounce telemetry — small, monospaced, muted. Lets an
          operator audit whether rapid filter toggling is actually being
          coalesced (dropped > 0 means the token guard saved a render). */}
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta font-mono text-muted-foreground/80 border-t border-border/40 pt-2"
        role="status"
        aria-label="Telemetria interna do debounce"
        title="Métricas internas: ajuda a auditar se o debounce/token-guard está coalescendo trocas rápidas de filtro"
      >
        <span>debounce telemetry</span>
        <span>
          · requests: <span className="text-foreground">{debounceStats.requested}</span>
        </span>
        <span>
          · dropped (token):{' '}
          <span className={debounceStats.dropped > 0 ? 'text-nexus-emerald' : 'text-foreground'}>
            {debounceStats.dropped}
          </span>
        </span>
        <span>
          · last:{' '}
          <span className="text-foreground">
            {debounceStats.lastDurationMs ?? '—'}
            {debounceStats.lastDurationMs != null ? 'ms' : ''}
          </span>
        </span>
        <span>
          · avg:{' '}
          <span className="text-foreground">
            {debounceStats.avgDurationMs ?? '—'}
            {debounceStats.avgDurationMs != null ? 'ms' : ''}
          </span>
        </span>
      </div>
      <ManualCopyDialog
        open={manualCopyUrl !== null}
        onOpenChange={(open) => {
          if (!open) setManualCopyUrl(null);
        }}
        value={manualCopyUrl ?? ''}
        label="URL do painel"
        reason="O navegador bloqueou o acesso à área de transferência (permissão negada, contexto inseguro ou janela sem foco)."
      />
    </div>
  );
}
