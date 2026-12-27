/**
 * Tracing — Exporters (fire-and-forget)
 */

import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';
import type { TraceData } from './tracingTypes';
import { asJson } from '@/lib/supabaseExtended';
import { carimboDoInquilino } from '@/lib/inquilino';

let langfuseConfig: { url: string; publicKey: string } | null = null;

export function configureLangfuse(url: string, publicKey: string): void {
  langfuseConfig = { url, publicKey };
}

export async function exportToSupabase(trace: TraceData): Promise<void> {
  try {
    // `trace_events` só aceita linha presa a uma sessão do gateway, então o insert daqui era
    // sempre recusado. O destino é o mesmo das edges (`traces` + `spans`), com o mesmo
    // `trace_id` que vai no `traceparent`. Entrada e saída ficam de fora: são o texto da
    // conversa, e `spans` é legível pelo workspace inteiro.
    const carimbo = await carimboDoInquilino();
    const { error } = await supabaseExternal.from('traces').insert({
      ...carimbo,
      trace_id: trace.trace_id,
      root_name: trace.spans[0]?.name ?? 'trace',
      agent_id: trace.agent_id ?? null,
      session_id: trace.session_id ?? null,
      workflow_id: trace.workflow_id ?? null,
      start_time: new Date(trace.start_time).toISOString(),
      end_time: trace.end_time ? new Date(trace.end_time).toISOString() : null,
      status: trace.status,
      source: 'browser',
      span_count: trace.spans.length,
    });
    if (error) throw new Error(error.message);
    if (trace.spans.length === 0) return;
    const { error: erroSpans } = await supabaseExternal.from('spans').insert(
      trace.spans.map((s) => ({
        ...carimbo,
        agent_id: trace.agent_id ?? null,
        trace_id: s.trace_id,
        // 16 dígitos, como vai no `traceparent`: é o pai que a edge grava nos spans dela.
        span_id: s.span_id.slice(0, 16),
        parent_span_id: s.parent_span_id?.slice(0, 16) ?? null,
        name: s.name,
        kind: s.kind,
        start_time: new Date(s.start_time).toISOString(),
        end_time: s.end_time ? new Date(s.end_time).toISOString() : null,
        duration_ms: s.duration_ms,
        status: s.status,
        status_message: s.status_message ?? null,
        attributes: asJson(s.attributes),
        events: asJson(s.events),
      })),
    );
    if (erroSpans) throw new Error(erroSpans.message);
  } catch (err: unknown) {
    logger.error('Trace export to Supabase failed', {
      trace_id: trace.trace_id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function exportToLangfuse(trace: TraceData): Promise<void> {
  if (!langfuseConfig) return;
  try {
    await fetch(`${langfuseConfig.url}/api/public/ingestion`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${btoa(`${langfuseConfig.publicKey}:`)}`,
      },
      body: JSON.stringify({
        batch: [
          {
            id: trace.trace_id,
            type: 'trace-create',
            timestamp: new Date(trace.start_time).toISOString(),
            body: {
              id: trace.trace_id,
              name: `agent-${trace.agent_id ?? 'unknown'}`,
              metadata: {
                span_count: trace.spans.length,
                workflow_id: trace.workflow_id,
              },
              input: trace.spans[0]?.input,
              output: trace.spans[trace.spans.length - 1]?.output,
            },
          },
        ],
      }),
    });
  } catch (err) {
    logger.error('Trace export to Langfuse failed', {
      trace_id: trace.trace_id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function exportUsageRecord(trace: TraceData): Promise<void> {
  const totalCost = trace.spans.reduce((s, sp) => s + Number(sp.attributes['cost.usd'] ?? 0), 0);
  if (totalCost <= 0) return;
  const totalTokens = trace.spans.reduce(
    (s, sp) =>
      s +
      Number(sp.attributes['gen_ai.usage.input_tokens'] ?? 0) +
      Number(sp.attributes['gen_ai.usage.output_tokens'] ?? 0),
    0,
  );
  try {
    const { error } = await supabaseExternal.from('usage_records').insert({
      ...(await carimboDoInquilino()),
      agent_id: trace.agent_id,
      record_type: 'llm_call',
      cost_usd: totalCost,
      tokens: totalTokens,
      metadata: { trace_id: trace.trace_id },
    });
    // supabase-js devolve o erro em vez de lançar.
    if (error) throw new Error(error.message);
  } catch (err) {
    logger.error('Usage record export failed', {
      trace_id: trace.trace_id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
