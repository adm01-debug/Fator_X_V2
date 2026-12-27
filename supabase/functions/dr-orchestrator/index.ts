import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

import { getCorsHeaders } from '../_shared/cors.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  parseBody,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { DrOrchestratorContracts } from '../_shared/contracts.ts';

Deno.serve(
  handlerComTelemetria('dr-orchestrator', async (req) => {
    const corsHeaders = getCorsHeaders(req);
    if (req.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    try {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) {
        return new Response(JSON.stringify({ error: 'auth required' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const url = requireEnv('SUPABASE_URL');
      const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
      const anonKey = requireEnv('SUPABASE_ANON_KEY');

      // Validate user
      const userClient = createClient(url, anonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const {
        data: { user },
        error: userErr,
      } = await userClient.auth.getUser();
      if (userErr || !user) {
        return new Response(JSON.stringify({ error: 'invalid auth' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const rate = await checkRateLimit(getRateLimitIdentifier(req, user.id), RATE_LIMITS.heavy);
      if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);

      // Antes: 400 com `{ error: 'Payload inválido', details: fieldErrors }`.
      // Agora é o 422 canônico com `fields[]` campo a campo.
      const { data: parsed, error: validationError } = await parseBody(
        req,
        DrOrchestratorContracts,
        { defaultVersion: 'v1' },
      );
      if (validationError) return validationError;
      const body = parsed!;

      const admin = createClient(url, serviceKey);

      // Step 1: snapshot via RPC (uses caller perms via userClient — admin check enforced)
      const startResp = await userClient.rpc('start_dr_drill', { p_drill_id: body.drill_id });
      if (startResp.error) {
        return new Response(JSON.stringify({ error: startResp.error.message }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const drillStartTime = Date.now();

      // Fetch drill targets
      const { data: drill } = await admin
        .from('dr_drills')
        .select('*')
        .eq('id', body.drill_id)
        .single();
      if (!drill) {
        return new Response(JSON.stringify({ error: 'drill not found' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Step 2: isolate (simulated — record step)
      await admin.rpc('record_dr_step', {
        p_drill_id: body.drill_id,
        p_step: 'isolate',
        p_status: 'started',
        p_metadata: { mode: 'shadow_schema_simulated' },
      });
      await new Promise((r) => setTimeout(r, 800));
      await admin.rpc('record_dr_step', {
        p_drill_id: body.drill_id,
        p_step: 'isolate',
        p_status: 'skipped',
        p_metadata: { simulated: true },
      });

      // Step 3: restore (simulated — re-read counts and compare)
      await admin.rpc('record_dr_step', {
        p_drill_id: body.drill_id,
        p_step: 'restore',
        p_status: 'started',
        p_metadata: { method: 'logical_replay_simulated' },
      });

      const { data: snapshots } = await admin
        .from('dr_snapshots')
        .select('*')
        .eq('drill_id', body.drill_id);

      let restoredCount = 0;
      let restoredRows = 0;
      for (const snap of snapshots ?? []) {
        restoredCount++;
        restoredRows += Number(snap.row_count) || 0;
        await new Promise((r) => setTimeout(r, 200));
      }

      await admin.rpc('record_dr_step', {
        p_drill_id: body.drill_id,
        p_step: 'restore',
        p_status: 'skipped',
        p_metadata: {
          simulated: true,
          tables_in_snapshot: restoredCount,
          rows_in_snapshot: restoredRows,
        },
      });

      // Step 4: validate (compare checksums)
      await admin.rpc('record_dr_step', {
        p_drill_id: body.drill_id,
        p_step: 'validate',
        p_status: 'started',
        p_metadata: { tables_to_validate: snapshots?.length ?? 0 },
      });

      const validationErrors: string[] = [];
      // Só contagem: o checksum do snapshot é calculado no banco, e não há função que o refaça.
      if (!snapshots?.length) validationErrors.push('nenhuma tabela foi copiada no snapshot');
      for (const snap of snapshots ?? []) {
        const { count, error: countErr } = await admin
          .from(snap.table_name)
          .select('*', { count: 'exact', head: true });
        // Tabela que não pôde ser lida não foi validada; antes ela contava como aprovada.
        if (countErr || typeof count !== 'number') {
          validationErrors.push(`${snap.table_name}: não pôde ser lida`);
          continue;
        }
        const drift = Math.abs(count - Number(snap.row_count));
        if (drift > Number(snap.row_count) * 0.1) {
          validationErrors.push(`${snap.table_name}: drift=${drift}`);
        }
      }
      const validationOk = validationErrors.length === 0;

      await admin.rpc('record_dr_step', {
        p_drill_id: body.drill_id,
        p_step: 'validate',
        p_status: validationOk ? 'succeeded' : 'failed',
        p_metadata: { validation_ok: validationOk, errors: validationErrors },
        p_error: validationErrors.length ? validationErrors.join('; ') : null,
      });

      // Step 5: complete
      const rtoActual = Math.floor((Date.now() - drillStartTime) / 1000);
      // Sem restore de verdade não há RPO a medir: fica nulo e o drill leva o aviso,
      // que a tela mostra junto do resultado.
      const rpoActual = null;
      const aviso = [
        'Simulação: nenhum restore foi executado; o RTO mede só a rotina simulada e o RPO não foi medido.',
        ...validationErrors,
      ].join('; ');

      const completeResp = await userClient.rpc('complete_dr_drill', {
        p_drill_id: body.drill_id,
        p_actual_rto_seconds: rtoActual,
        p_actual_rpo_seconds: rpoActual,
        p_success: validationOk,
        p_error_message: aviso,
      });

      if (completeResp.error) {
        console.error('dr-orchestrator complete_dr_drill error:', completeResp.error);
        return new Response(JSON.stringify({ error: 'Internal server error' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(
        JSON.stringify({
          status: validationOk ? 'completed' : 'failed',
          rto_actual: rtoActual,
          rpo_actual: rpoActual,
          simulated: true,
          rto_target: drill.rto_target_seconds,
          rpo_target: drill.rpo_target_seconds,
          tables_validated: snapshots?.length ?? 0,
          validation_errors: validationErrors,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    } catch (e) {
      console.error('dr-orchestrator error:', e);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }),
);
