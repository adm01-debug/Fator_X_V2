/**
 * Modos de falha do SLO Dashboard.
 *
 * Um bucket da série temporal conta como violação quando dispara pelo menos um
 * dos modos ativos. A classificação é pura para poder ser testada sem montar a
 * página inteira.
 *
 * - `error`    → bucket tem ao menos 1 trace com level=error
 * - `critical` → P95 do bucket excede o alvo de P99 (outliers severos)
 * - `latency`  → P95 do bucket excede o alvo de P95
 * - `tool`     → bucket tem ao menos 1 falha de ferramenta (event=tool.call,
 *                level=error). O RPC `get_slo_summary` já devolve
 *                `tool_errors` por bucket, então o filtro é real — nada aqui
 *                depende de dado que não exista.
 */
import { SLO_TARGETS } from './sloTargets';
import type { SLOTimeseriesPoint } from './sloService';

export type FailureMode = 'error' | 'critical' | 'latency' | 'tool';

export const ALL_FAILURE_MODES: readonly FailureMode[] = [
  'error',
  'critical',
  'latency',
  'tool',
] as const;

/**
 * Metadados por modo. `swatchClass` pinta o ponto da legenda e a célula da
 * faixa; usamos tokens nexus-* distintos para os quatro modos ficarem
 * separáveis mesmo com deficiência de visão de cores.
 */
export const FAILURE_MODE_META: Record<
  FailureMode,
  {
    label: string;
    description: string;
    swatchClass: string;
    /** Equivalente hexadecimal do token — SVG/gradiente não leem classe Tailwind. */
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
    label: 'Ferramentas',
    description: 'Buckets com pelo menos 1 falha de ferramenta (event=tool.call, level=error)',
    swatchClass: 'bg-nexus-teal',
    cssVar: 'hsl(var(--nexus-teal))',
  },
};

/** Classifica um bucket contra o conjunto de modos ativos. */
export function classifyBucket(
  p: { errors: number; p95_ms: number; tool_errors?: number | null },
  modes: ReadonlySet<FailureMode>,
): FailureMode[] {
  const matched: FailureMode[] = [];
  if (modes.has('error') && p.errors > 0) matched.push('error');
  if (modes.has('critical') && p.p95_ms > SLO_TARGETS.p99LatencyMs) matched.push('critical');
  if (modes.has('latency') && p.p95_ms > SLO_TARGETS.p95LatencyMs) matched.push('latency');
  if (modes.has('tool') && (p.tool_errors ?? 0) > 0) matched.push('tool');
  return matched;
}

/**
 * Contagem por modo, independente do filtro ativo, para a tabela de
 * detalhamento mostrar sempre os quatro lado a lado. Um bucket pode contar em
 * mais de um modo (ex.: bucket com erro que também está lento).
 */
export function countByMode(
  series: SLOTimeseriesPoint[] | undefined,
): Record<FailureMode, number> {
  const acc: Record<FailureMode, number> = { error: 0, critical: 0, latency: 0, tool: 0 };
  for (const p of series ?? []) {
    if (p.errors > 0) acc.error += 1;
    if (p.p95_ms > SLO_TARGETS.p99LatencyMs) acc.critical += 1;
    if (p.p95_ms > SLO_TARGETS.p95LatencyMs) acc.latency += 1;
    if ((p.tool_errors ?? 0) > 0) acc.tool += 1;
  }
  return acc;
}
