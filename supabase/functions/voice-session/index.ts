import { getCorsHeaders } from '../_shared/cors.ts';
import {
  authenticateRequest,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  parseBody,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { VoiceSessionContracts } from '../_shared/contracts.ts';

Deno.serve(handlerComTelemetria('voice-session', async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  try {
    // O helper resolve o workspace pela filiação. A busca por `owner_id` devolvia nulo para o
    // colaborador convidado, e a policy de INSERT recusava a sessão dele.
    const auth = await authenticateRequest(req, { requireWorkspace: true });
    if (auth.error) return auth.error;
    const { user, supabase, workspaceId } = auth;

    const identifier = getRateLimitIdentifier(req, user.id);
    const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
    if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);

    // Antes devolvia 400 `{ error: 'Payload inválido', details: fieldErrors }`; agora o
    // 422 canônico `{ error, code, message, fields[] }`.
    const { data: parsed, error: validationError } = await parseBody(req, VoiceSessionContracts, {
      defaultVersion: 'v1',
    });
    if (validationError) return validationError;
    const { action, agent_id, session_id } = parsed!;

    if (action === 'start') {
      const { data, error } = await supabase
        .from('voice_sessions')
        .insert({
          user_id: user.id,
          workspace_id: workspaceId,
          agent_id: agent_id || null,
          status: 'active',
        })
        .select()
        .single();
      if (error) throw error;
      return new Response(JSON.stringify(data), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'end') {
      if (!session_id)
        return new Response(JSON.stringify({ error: 'session_id required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      const { data: session } = await supabase
        .from('voice_sessions')
        .select('started_at')
        .eq('id', session_id)
        .maybeSingle();
      const duration_ms = session ? Date.now() - new Date(session.started_at).getTime() : 0;
      const { data, error } = await supabase
        .from('voice_sessions')
        .update({
          status: 'ended',
          ended_at: new Date().toISOString(),
          duration_ms,
        })
        .eq('id', session_id)
        .select()
        .single();
      if (error) throw error;
      return new Response(JSON.stringify(data), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'invalid action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error('voice-session error:', e);
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}));
