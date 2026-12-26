// Sprint 33: Incident Orchestrator — executes playbook actions sequentially
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { z } from '../_shared/mod.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  authenticateRequest,
  validateWorkspaceMembership,
} from '../_shared/mod.ts';

import { getCorsHeaders } from '../_shared/cors.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { runIncidentActions, type IncidentDb } from './actions.ts';

const InputSchema = z.object({
  playbook_id: z.string().uuid(),
  trigger_event: z.record(z.string(), z.unknown()).optional(),
  triggered_by: z.string().max(120).optional(),
});

Deno.serve(
  handlerComTelemetria('incident-orchestrator', async (req) => {
    const corsHeaders = getCorsHeaders(req);
    if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

    const identifier = getRateLimitIdentifier(req);
    const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
    if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);

    // Etapa 012: a function pausa TODOS os agentes do workspace do playbook
    // (`.from('agents').update({ status: 'draft' })`) e desliga os chaos_experiments.
    // Sem identidade, um POST anonimo com um uuid de playbook valido derrubava a
    // operacao de um cliente. Chamador unico: a UI (`src/services/incidentService.ts:105`).
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    try {
      const raw = await req.json().catch(() => null);
      const parsed = InputSchema.safeParse(raw);
      if (!parsed.success) {
        return new Response(
          JSON.stringify({ error: 'Payload inválido', details: parsed.error.flatten() }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      const { playbook_id, trigger_event, triggered_by } = parsed.data;

      const supabase = createClient(
        requireEnv('SUPABASE_URL'),
        requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
      );

      // Etapa 012 do docs/qa/04-PLANO.md, item 2: o `workspace_id` nao vem do chamador,
      // vem do playbook — entao conhecer o uuid do playbook era a credencial de fato.
      // A ordem correta e: carregar o playbook, conferir que o usuario pertence ao
      // workspace DELE e so entao agir. O `create_incident_run` saiu de cima deste
      // bloco de proposito: criar o run antes da autorizacao ja escrevia no banco de
      // um cliente por ordem de terceiro.
      const { data: pb } = await supabase
        .from('incident_playbooks')
        .select('*')
        .eq('id', playbook_id)
        .single();
      if (!pb) throw new Error('playbook not found');

      const isMember = await validateWorkspaceMembership(supabase, auth.user.id, pb.workspace_id);
      if (!isMember) {
        return new Response(JSON.stringify({ error: 'Forbidden' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Pelo cliente do usuário: a RPC só responde por `auth.uid()`.
      const { data: isAdmin, error: adminErr } = await auth.supabase.rpc('is_workspace_admin', {
        _user_id: auth.user.id,
        _workspace_id: pb.workspace_id,
      });
      if (adminErr) throw adminErr;

      // Create run (returns null if cooldown)
      const { data: runId, error: runErr } = await supabase.rpc('create_incident_run', {
        p_playbook_id: playbook_id,
        p_triggered_by: triggered_by ?? 'orchestrator',
        p_trigger_event: trigger_event ?? {},
      });
      if (runErr) throw runErr;
      if (!runId) {
        return new Response(JSON.stringify({ skipped: true, reason: 'cooldown_or_disabled' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { status: overallStatus, results } = await runIncidentActions(
        supabase as unknown as IncidentDb,
        pb.workspace_id,
        pb.actions || [],
        isAdmin === true,
      );

      const { error: updateErr } = await supabase.rpc('update_incident_run', {
        p_run_id: runId,
        p_status: overallStatus,
        p_action_results: results,
        p_notes: null,
      });
      if (updateErr) throw updateErr;

      return new Response(JSON.stringify({ run_id: runId, status: overallStatus, results }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } catch (e) {
      console.error('orchestrator error', e);
      return new Response(JSON.stringify({ error: 'Falha ao orquestrar o incidente' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }),
);
