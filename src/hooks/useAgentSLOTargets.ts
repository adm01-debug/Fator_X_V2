/**
 * Persiste metas SLO ajustáveis por agente em localStorage.
 */
import { useCallback, useEffect, useState } from 'react';
import { SLO_TARGETS, SLO_WARNING } from '@/lib/slo/sloTargets';

export interface SLOTargetsConfig {
  p50: number;
  p95: number;
  p99: number;
  availability: number; // %
  errorBudget: number; // %
}

// Alvos vem de src/lib/slo/sloTargets.ts (fonte unica): a tela do agente nao
// pode exigir 99,5% quando o dashboard e os alertas de SLO usam 99%.
export const DEFAULT_SLO_TARGETS: SLOTargetsConfig = {
  p50: 800,
  p95: SLO_TARGETS.p95LatencyMs,
  p99: SLO_TARGETS.p99LatencyMs,
  availability: SLO_TARGETS.successRatePct,
  errorBudget: SLO_TARGETS.errorBudgetPct,
};

export const SLO_AVAILABILITY_WARNING_PCT = SLO_WARNING.successRatePct;

const KEY = (agentId: string) => `nexus-slo-targets-${agentId}`;

export function useAgentSLOTargets(agentId: string) {
  const [targets, setTargetsState] = useState<SLOTargetsConfig>(DEFAULT_SLO_TARGETS);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY(agentId));
      if (raw) {
        const parsed = JSON.parse(raw);
        setTargetsState({ ...DEFAULT_SLO_TARGETS, ...parsed });
      } else {
        setTargetsState(DEFAULT_SLO_TARGETS);
      }
    } catch {
      setTargetsState(DEFAULT_SLO_TARGETS);
    }
  }, [agentId]);

  const setTargets = useCallback(
    (next: Partial<SLOTargetsConfig>) => {
      setTargetsState((prev) => {
        const merged = { ...prev, ...next };
        try {
          localStorage.setItem(KEY(agentId), JSON.stringify(merged));
        } catch {
          /* noop */
        }
        return merged;
      });
    },
    [agentId],
  );

  const reset = useCallback(() => {
    try {
      localStorage.removeItem(KEY(agentId));
    } catch {
      /* noop */
    }
    setTargetsState(DEFAULT_SLO_TARGETS);
  }, [agentId]);

  return { targets, setTargets, reset };
}
