/**
 * Nexus Agents Studio — Health Service
 * Wraps the health-check Edge Function for system observability.
 */
import { logger } from '@/lib/logger';
import { supabaseExternal } from '@/integrations/supabase/externalClient';;

export type HealthStatus = 'healthy' | 'degraded' | 'down' | 'unknown';

export interface HealthCheckEntry {
  status: HealthStatus;
  latency_ms?: number;
  error?: string;
}

export interface SystemHealth {
  status: HealthStatus;
  checks: Record<string, HealthCheckEntry>;
  uptime_ms: number;
  timestamp: string;
  version: string;
}

/** Track consecutive failures to suppress repetitive logs */
let consecutiveFailures = 0;

const DOWN_SNAPSHOT = (error: string): SystemHealth => ({
  status: 'down',
  checks: { gateway: { status: 'down', error } },
  uptime_ms: 0,
  timestamp: new Date().toISOString(),
  version: 'unknown',
});

/** Spans gravados em `trace_events` nas últimas 24h (os que a RLS deixa o usuário ver). */
export async function countTraceEvents24h(): Promise<number> {
  const desde = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error } = await supabaseExternal
    .from('trace_events')
    .select('id', { count: 'exact', head: true })
    .gte('created_at', desde);
  if (error) throw error;
  return count ?? 0;
}

/**
 * Invokes the health-check edge function and returns the system health snapshot.
 * Never throws — returns a `down` snapshot on any failure.
 * Suppresses repetitive error logs after the first failure.
 */
export async function getSystemHealth(): Promise<SystemHealth> {
  try {
    const { data, error } = await supabaseExternal.functions.invoke('health-check', {
      method: 'GET',
    });
    if (error) {
      consecutiveFailures++;
      // Only log the first failure and then every 10th to avoid console spam
      if (consecutiveFailures === 1) {
        logger.warn('health-check unavailable (will suppress further logs)', { error: error.message });
      } else if (consecutiveFailures % 10 === 0) {
        logger.warn(`health-check still unavailable (${consecutiveFailures} consecutive failures)`);
      }
      return DOWN_SNAPSHOT(error.message);
    }
    // Reset on success
    if (consecutiveFailures > 0) {
      logger.info('health-check recovered after ' + consecutiveFailures + ' failures');
      consecutiveFailures = 0;
    }
    return data as SystemHealth;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    consecutiveFailures++;
    if (consecutiveFailures === 1) {
      logger.warn('health-check transport error (will suppress further logs)', { error: message });
    }
    return DOWN_SNAPSHOT(message);
  }
}

/**
 * Tailwind / hex tokens for health status badges.
 * Aligned with Nexus design system colors.
 */
export function statusColor(status: HealthStatus): string {
  switch (status) {
    case 'healthy':
      return 'hsl(var(--nexus-emerald))';
    case 'degraded':
      return 'hsl(var(--nexus-amber))';
    case 'down':
      return 'hsl(var(--nexus-rose))';
    default:
      return 'hsl(var(--nexus-purple))';
  }
}

export function statusLabel(status: HealthStatus): string {
  switch (status) {
    case 'healthy':
      return 'Saudável';
    case 'degraded':
      return 'Degradado';
    case 'down':
      return 'Fora do ar';
    default:
      return 'Desconhecido';
  }
}
