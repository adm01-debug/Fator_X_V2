import { pingTarget } from './sonda.ts';

/**
 * synthetic-runner — executa checks sintéticos pendentes (cron 1min).
 *
 * Lê `synthetic_checks` enabled cujo last_run_at + interval <= now(),
 * pinga o target, mede latência, insere `synthetic_results` e atualiza
 * `consecutive_failures`. Pode também rodar 1 check on-demand via POST { check_id }.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  parseBody,
} from '../_shared/mod.ts';

import { SyntheticRunnerContracts } from '../_shared/contracts.ts';
import { getCorsHeaders } from '../_shared/cors.ts';
import { identifyCaller } from '../_shared/callerIdentity.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
const SUPABASE_URL = requireEnv('SUPABASE_URL');
const SERVICE_ROLE = requireEnv('SUPABASE_SERVICE_ROLE_KEY');

interface Check {
  id: string;
  workspace_id: string;
  target: string;
  interval_minutes: number;
  expected_status_max_ms: number;
  consecutive_failures: number;
  last_run_at: string | null;
}


Deno.serve(handlerComTelemetria('synthetic-runner', async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const identifier = getRateLimitIdentifier(req);
  const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
  if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

  // Etapa 015 do docs/qa/04-PLANO.md: o handler nao estabelecia quem chamou, e um
  // POST anonimo fazia o sistema disparar sondas autenticadas com a service_role
  // contra o llm-gateway (chamada de LLM paga) e o agent-workflow-runner. Dois
  // chamadores legitimos: o job agendado (`x-cron-secret`) e o modo on-demand da
  // tela (`src/services/syntheticService.ts:100`). Mesmo portao das etapas
  // 008/009/019 — ver `_shared/callerIdentity.ts`.
  const caller = await identifyCaller(req, admin, {
    jobName: 'synthetic-runner',
    requireWorkspace: true,
  });
  if (caller.kind === 'denied') return caller.error;

  try {
    let checks: Check[] = [];

    // On-demand mode: { check_id }
    if (req.method === 'POST') {
      // Antes: 400 `{ error: 'Payload inválido', details: <fieldErrors do zod> }`.
      // Agora e o 422 canonico. `allowEmptyBody` preserva a invocacao por cron, que
      // chega sem corpo e antes caia no `catch(() => ({}))`.
      const { data: body, error: validationError } = await parseBody(
        req,
        SyntheticRunnerContracts,
        { defaultVersion: 'v1', allowEmptyBody: true },
      );
      if (validationError) return validationError;
      if (body!.check_id) {
        // Chamador usuario so alcanca check do proprio workspace: sem este filtro
        // o `check_id` seria a credencial de fato (etapa 015, item 3).
        let query = admin
          .from('synthetic_checks')
          .select('*')
          .eq('id', body!.check_id)
          .eq('enabled', true);
        if (caller.kind === 'user' && caller.workspaceId) {
          query = query.eq('workspace_id', caller.workspaceId);
        }
        const { data } = await query.maybeSingle();
        if (data) checks = [data as Check];
      }
    }

    // Cron mode: pick all due checks
    if (checks.length === 0) {
      const { data } = await admin
        .from('synthetic_checks')
        .select('*')
        .eq('enabled', true)
        .limit(50);
      const now = Date.now();
      checks = (data ?? []).filter((c: Check) => {
        if (!c.last_run_at) return true;
        const due = new Date(c.last_run_at).getTime() + c.interval_minutes * 60_000;
        return due <= now;
      });
    }

    const results: Array<{ check_id: string; success: boolean; latency_ms: number }> = [];

    for (const check of checks) {
      const ping = await pingTarget(check.target);
      const latencyOk = ping.latency_ms <= check.expected_status_max_ms;
      const finalSuccess = ping.success && latencyOk;
      const errorMsg =
        ping.error ??
        (latencyOk ? null : `latency ${ping.latency_ms}ms > ${check.expected_status_max_ms}ms`);

      await admin.from('synthetic_results').insert({
        check_id: check.id,
        success: finalSuccess,
        latency_ms: ping.latency_ms,
        status_code: ping.status_code,
        error_message: errorMsg,
      });

      const newFailures = finalSuccess ? 0 : check.consecutive_failures + 1;
      await admin
        .from('synthetic_checks')
        .update({
          last_run_at: new Date().toISOString(),
          consecutive_failures: newFailures,
        })
        .eq('id', check.id);

      results.push({ check_id: check.id, success: finalSuccess, latency_ms: ping.latency_ms });
    }

    return new Response(JSON.stringify({ ran: results.length, results }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error('synthetic-runner error', e);
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}));
