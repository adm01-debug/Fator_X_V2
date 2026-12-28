/**
 * Série horária de SLO (`slo_metrics_hourly`).
 *
 * `/observability/slo` lia `get_slo_summary`, que entrega o número da janela
 * inteira. A view horária, declarada no schema e nunca lida (medido em
 * 17/12/2026), é o que mostra **quando** o SLO caiu: um p95 ruim distribuído
 * pelo dia e um p95 ruim concentrado em duas horas pedem ações diferentes.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { classificarErro, type DisponibilidadeObjeto } from '@/lib/postgrestAvailability';

/** Maior janela, em horas: 7 dias. */
export const MAX_BUCKETS = 168;

export interface BucketHorario {
  bucket_hour: string;
  agent_id: string | null;
  total_traces: number | null;
  error_count: number | null;
  /** Fração de 0 a 1, contada em traces (a view entrega de 0 a 100). */
  success_rate: number | null;
  p50_latency_ms: number | null;
  p95_latency_ms: number | null;
  p99_latency_ms: number | null;
  total_tokens: number | null;
  total_cost_usd: number | null;
  /** Quantas linhas usuário × agente formam a hora; acima de 1, a latência é a do pior grupo. */
  grupos?: number;
}

function maior(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  return b === null ? a : Math.max(a, b);
}

/** A view tem uma linha por hora × usuário × agente; a série é por hora. */
function agruparPorHora(linhas: BucketHorario[]): BucketHorario[] {
  const horas = new Map<string, BucketHorario>();
  for (const l of linhas) {
    const h = horas.get(l.bucket_hour);
    horas.set(l.bucket_hour, {
      bucket_hour: l.bucket_hour,
      agent_id: h && h.agent_id !== l.agent_id ? null : l.agent_id,
      total_traces: (h?.total_traces ?? 0) + Number(l.total_traces ?? 0),
      error_count: (h?.error_count ?? 0) + Number(l.error_count ?? 0),
      success_rate: null,
      p50_latency_ms: maior(h?.p50_latency_ms ?? null, l.p50_latency_ms),
      p95_latency_ms: maior(h?.p95_latency_ms ?? null, l.p95_latency_ms),
      p99_latency_ms: maior(h?.p99_latency_ms ?? null, l.p99_latency_ms),
      total_tokens: (h?.total_tokens ?? 0) + Number(l.total_tokens ?? 0),
      total_cost_usd: (h?.total_cost_usd ?? 0) + Number(l.total_cost_usd ?? 0),
      grupos: (h?.grupos ?? 0) + 1,
    });
  }
  return [...horas.values()].map((h) => ({
    ...h,
    success_rate: h.total_traces ? (h.total_traces - (h.error_count ?? 0)) / h.total_traces : null,
  }));
}

export interface LeituraSerieHoraria {
  objeto: string;
  disponibilidade: DisponibilidadeObjeto;
  linhas: BucketHorario[];
}

/**
 * Buckets horários mais recentes.
 *
 * @param horas janela em horas (teto de 168 = 7 dias).
 * @param agentId quando informado, restringe a um agente.
 */
export async function lerSerieHoraria(horas = 24, agentId?: string): Promise<LeituraSerieHoraria> {
  const objeto = 'slo_metrics_hourly';
  const limite = Math.min(Math.max(horas, 1), MAX_BUCKETS);
  const desde = new Date(Date.now() - limite * 3_600_000).toISOString();

  const linhas: BucketHorario[] = [];
  // O PostgREST corta cada resposta em 1000 linhas: lê até o fim da janela.
  for (let de = 0; ; de += 1000) {
    let q = supabaseExternal
      .from(objeto)
      .select(
        'bucket_hour, agent_id, total_traces, error_count, success_rate, p50_latency_ms, p95_latency_ms, p99_latency_ms, total_tokens, total_cost_usd',
      )
      .gte('bucket_hour', desde)
      .order('bucket_hour', { ascending: false })
      .order('user_id')
      .order('agent_id')
      .range(de, de + 999);
    if (agentId) q = q.eq('agent_id', agentId);

    const { data, error } = await q;

    const disponibilidade = classificarErro(error);
    if (disponibilidade === null) throw error;
    if (disponibilidade !== 'ok') return { objeto, disponibilidade, linhas: [] };
    linhas.push(...((data ?? []) as BucketHorario[]));
    if ((data ?? []).length < 1000) break;
  }
  return { objeto, disponibilidade: 'ok', linhas: agruparPorHora(linhas) };
}

export interface PiorHora {
  bucket_hour: string;
  p95_latency_ms: number | null;
  success_rate: number | null;
  error_count: number | null;
}

/**
 * A hora com maior p95 na janela — o ponto por onde se começa a investigar.
 * Ignora bucket sem p95 e sem tráfego.
 */
export function piorHoraPorP95(linhas: BucketHorario[]): PiorHora | null {
  const comDado = linhas.filter((l) => l.p95_latency_ms !== null && (l.total_traces ?? 0) > 0);
  if (comDado.length === 0) return null;
  const pior = comDado.reduce((a, b) =>
    (b.p95_latency_ms ?? 0) > (a.p95_latency_ms ?? 0) ? b : a,
  );
  return {
    bucket_hour: pior.bucket_hour,
    p95_latency_ms: pior.p95_latency_ms,
    success_rate: pior.success_rate,
    error_count: pior.error_count,
  };
}

/** Totais da janela, para a tela não somar dentro do JSX. */
export function totaisDaJanela(linhas: BucketHorario[]): {
  traces: number;
  erros: number;
  custoUsd: number;
  tokens: number;
  taxaSucesso: number | null;
} {
  const traces = linhas.reduce((s, l) => s + (l.total_traces ?? 0), 0);
  const erros = linhas.reduce((s, l) => s + (l.error_count ?? 0), 0);
  return {
    traces,
    erros,
    custoUsd: linhas.reduce((s, l) => s + (l.total_cost_usd ?? 0), 0),
    tokens: linhas.reduce((s, l) => s + (l.total_tokens ?? 0), 0),
    taxaSucesso: traces > 0 ? (traces - erros) / traces : null,
  };
}
