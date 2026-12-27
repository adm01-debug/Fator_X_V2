import { fetchWithTimeout } from '../_shared/retry.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

import { getCorsHeaders } from '../_shared/cors.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  sharedRateLimitResponse,
  requireEnv,
  parseBody,
} from '../_shared/mod.ts';
import {
  AI_API_KEY_ENV,
  AI_CHAT_COMPLETIONS_URL,
  AI_CHAT_DEFAULTS,
  aiModel,
  registrarConsumoLlm,
} from '../_shared/ai-provider.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { VoiceSynthesizeContracts } from '../_shared/contracts.ts';

const MODELO_SINTESE = aiModel('google/gemini-2.5-flash');

Deno.serve(handlerComTelemetria('voice-synthesize', async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  const identifier = getRateLimitIdentifier(req);
  const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
  if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);
  try {
    const auth = req.headers.get('Authorization');
    if (!auth)
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    const supabase = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: auth } },
    });
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user)
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    // A cota acima vale por instância; esta soma todas, porque cada chamada é paga.
    const semCota = await sharedRateLimitResponse(
      supabase,
      user.id,
      'voice-synthesize',
      RATE_LIMITS.heavy,
      corsHeaders,
    );
    if (semCota) return semCota;

    // Antes devolvia 400 `{ error: 'Payload inválido', details: flatten() }`; agora o
    // 422 canônico `{ error, code, message, fields[] }`.
    const { data: parsed, error: validationError } = await parseBody(
      req,
      VoiceSynthesizeContracts,
      { defaultVersion: 'v1' },
    );
    if (validationError) return validationError;
    const { user_text, session_id, agent_id } = parsed!;

    let agentPersona =
      'Você é um assistente conversacional natural e cordial, falando em português do Brasil.';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    let history: any[] = [];
    if (agent_id) {
      const { data: agent } = await supabase
        .from('agents')
        .select('persona, mission')
        .eq('id', agent_id)
        .maybeSingle();
      if (agent)
        agentPersona = `${agent.persona || ''}\n\nMissão: ${agent.mission || ''}\n\nResponda de forma curta e conversacional para áudio (≤2 frases, ~30s falados).`;
    }
    let workspaceDaSessao: string | null = null;
    if (session_id) {
      const { data: session } = await supabase
        .from('voice_sessions')
        .select('transcript, workspace_id')
        .eq('id', session_id)
        .maybeSingle();
      if (session) {
        workspaceDaSessao = session.workspace_id ?? null;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
        history = ((session.transcript as any[]) || [])
          .slice(-10)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
          .map((t: any) => ({ role: t.role === 'user' ? 'user' : 'assistant', content: t.text }));
      }
    }

    const LOVABLE_API_KEY = requireEnv(AI_API_KEY_ENV);

    const aiResp = await fetchWithTimeout(AI_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...AI_CHAT_DEFAULTS,
        messages: [
          { role: 'system', content: agentPersona },
          ...history,
          { role: 'user', content: user_text },
        ],
      }),
    });

    if (!aiResp.ok) {
      const t = await aiResp.text();
      if (aiResp.status === 429)
        return new Response(JSON.stringify({ error: 'Rate limit excedido' }), {
          status: 429,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      if (aiResp.status === 402)
        return new Response(JSON.stringify({ error: 'Créditos insuficientes' }), {
          status: 402,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      console.error('AI gateway error:', aiResp.status, t);
      return new Response(JSON.stringify({ error: 'Synthesis failed' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const json = await aiResp.json();
    // Etapa 126: consumo da síntese vai para `usage_records`.
    await registrarConsumoLlm(
      createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
      { caller: 'voice-synthesize', workspaceId: workspaceDaSessao, userId: user.id },
      MODELO_SINTESE,
      json?.usage,
    );
    const reply = (json?.choices?.[0]?.message?.content || '').trim();
    const tokens = json?.usage?.total_tokens || 0;
    const costCents = Math.ceil(tokens * 0.0003); // ~$0.30/1M tokens flash

    if (session_id) {
      const { data: session } = await supabase
        .from('voice_sessions')
        .select('transcript, cost_cents, audio_out_seconds')
        .eq('id', session_id)
        .maybeSingle();
      if (session) {
        const newTranscript = [
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
          ...((session.transcript as any[]) || []),
          { role: 'assistant', text: reply, ts: new Date().toISOString() },
        ];
        const approxSpeechSec = Math.max(1, reply.split(/\s+/).length / 2.5); // ~150 wpm
        await supabase
          .from('voice_sessions')
          .update({
            transcript: newTranscript,
            cost_cents: (session.cost_cents || 0) + costCents,
            audio_out_seconds: Number(session.audio_out_seconds || 0) + approxSpeechSec,
          })
          .eq('id', session_id);
      }
    }

    return new Response(JSON.stringify({ reply, cost_cents: costCents }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error('voice-synthesize error:', e);
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}));
