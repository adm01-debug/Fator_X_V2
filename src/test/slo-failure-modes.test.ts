/**
 * Guarda do filtro "Falhas de ferramenta" do SLO Dashboard.
 *
 * O botão ficou desabilitado por meses ("Tool failures (em breve)") porque se
 * acreditava que o RPC não separava erros de ferramenta. Ele separa: cada ponto
 * da série já traz `tool_errors`. Este teste prende o comportamento agora que o
 * modo é real.
 */
import { describe, expect, it } from 'vitest';
import {
  ALL_FAILURE_MODES,
  classifyBucket,
  countByMode,
  type FailureMode,
} from '@/lib/slo/failureModes';
import { SLO_TARGETS } from '@/lib/slo/sloTargets';
import type { SLOTimeseriesPoint } from '@/lib/slo/sloService';

const all = new Set<FailureMode>(ALL_FAILURE_MODES);
const only = (...m: FailureMode[]) => new Set<FailureMode>(m);

const bucket = (over: Partial<SLOTimeseriesPoint> = {}): SLOTimeseriesPoint => ({
  bucket_hour: '2026-12-15T03:00:00Z',
  total: 10,
  errors: 0,
  p50_ms: 100,
  p95_ms: 200,
  ...over,
});

describe('modo de falha "tool"', () => {
  it('conta apenas buckets com falha de ferramenta', () => {
    const counts = countByMode([
      bucket({ tool_errors: 2 }),
      bucket({ tool_errors: 0 }),
      bucket({ tool_errors: 3, errors: 3 }),
    ]);
    expect(counts.tool).toBe(2);
    expect(counts.error).toBe(1);
  });

  it('dispara quando o bucket tem tool_errors > 0', () => {
    expect(classifyBucket(bucket({ tool_errors: 1 }), only('tool'))).toEqual(['tool']);
  });

  it('nao dispara sem falha de ferramenta, mesmo com erro comum', () => {
    expect(classifyBucket(bucket({ errors: 5, tool_errors: 0 }), only('tool'))).toEqual([]);
  });

  it('tolera RPC antigo sem o campo tool_errors', () => {
    const semCampo = { errors: 0, p95_ms: 100 };
    expect(classifyBucket(semCampo, only('tool'))).toEqual([]);
    expect(countByMode([bucket()]).tool).toBe(0);
  });

  it('respeita o filtro ativo quando os modos sao combinados', () => {
    const b = bucket({ errors: 1, tool_errors: 1, p95_ms: SLO_TARGETS.p99LatencyMs + 1 });
    expect(classifyBucket(b, all)).toEqual(['error', 'tool', 'critical', 'latency']);
    expect(classifyBucket(b, only('tool', 'latency'))).toEqual(['tool', 'latency']);
  });
});
