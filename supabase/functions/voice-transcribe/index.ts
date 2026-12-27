import { fetchWithTimeout } from '../_shared/retry.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

import { getCorsHeaders } from '../_shared/cors.ts';
import { tipoDoAudio } from '../audio-transcribe/formatos.ts';
import {
  OPENROUTER_API_KEY_ENV,
  OPENROUTER_BASE_URL,
  registrarConsumoLlm,
} from '../_shared/ai-provider.ts';

// Áudio continua na OpenRouter: o DeepSeek não aceita áudio no chat. O `gemini-2.5-flash` saiu do
// catálogo da OpenRouter.
const MODELO_TRANSCRICAO = 'google/gemini-3-flash-preview';

const FORMATOS: Record<string, string> = {
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/ogg': 'ogg',
  'audio/flac': 'flac',
  'audio/webm': 'webm',
  'audio/wav': 'wav',
};

/** `format` do campo de áudio, pelos primeiros bytes: o tipo que o navegador informa pode vir vazio. */
function formatoDoAudio(base64: string): string {
  const inicio = Uint8Array.from(atob(base64.slice(0, 64)), (c) => c.charCodeAt(0));
  return FORMATOS[tipoDoAudio(inicio)] ?? 'wav';
}
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  sharedRateLimitResponse,
  requireEnv,
  parseBody,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { VoiceTranscribeContracts } from '../_shared/contracts.ts';

Deno.serve(handlerComTelemetria('voice-transcribe', async (req) => {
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
      'voice-transcribe',
      RATE_LIMITS.heavy,
      corsHeaders,
    );
    if (semCota) return semCota;

    // Antes devolvia 400 `{ error: 'Payload inválido', details: flatten() }`; agora o
    // 422 canônico `{ error, code, message, fields[] }`.
    const { data: parsed, error: validationError } = await parseBody(
      req,
      VoiceTranscribeContracts,
      { defaultVersion: 'v1' },
    );
    if (validationError) return validationError;
    const { audio_base64, session_id } = parsed!;

    const apiKey = requireEnv(OPENROUTER_API_KEY_ENV);

    const aiResp = await fetchWithTimeout(`${OPENROUTER_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODELO_TRANSCRICAO,
        messages: [
          {
            role: 'system',
            content:
              'You are a transcription engine. Return ONLY the verbatim spoken text in the original language. No commentary, no formatting, no quotes.',
          },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Transcreva o áudio a seguir literalmente:' },
              {
                type: 'input_audio',
                input_audio: { data: audio_base64, format: formatoDoAudio(audio_base64) },
              },
            ],
          },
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
      return new Response(JSON.stringify({ error: 'Transcription failed' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const json = await aiResp.json();
    const text = (json?.choices?.[0]?.message?.content || '').trim();

    // Etapa 126: a transcrição é chamada paga; o workspace vem da sessão de voz.
    let workspaceDaSessao: string | null = null;
    if (session_id) {
      const { data: sessao } = await supabase
        .from('voice_sessions')
        .select('workspace_id')
        .eq('id', session_id)
        .maybeSingle();
      workspaceDaSessao = sessao?.workspace_id ?? null;
    }
    await registrarConsumoLlm(
      createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
      { caller: 'voice-transcribe', workspaceId: workspaceDaSessao, userId: user.id },
      MODELO_TRANSCRICAO,
      json?.usage,
    );

    // Estimar duração (rough): tamanho base64 / ~16kbps webm
    const approxBytes = (audio_base64.length * 3) / 4;
    const approxSeconds = Math.max(0.5, approxBytes / 2000);

    if (session_id) {
      const { data: session } = await supabase
        .from('voice_sessions')
        .select('transcript, audio_in_seconds')
        .eq('id', session_id)
        .maybeSingle();
      if (session) {
        const newTranscript = [
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
          ...((session.transcript as any[]) || []),
          { role: 'user', text, ts: new Date().toISOString() },
        ];
        await supabase
          .from('voice_sessions')
          .update({
            transcript: newTranscript,
            audio_in_seconds: Number(session.audio_in_seconds || 0) + approxSeconds,
          })
          .eq('id', session_id);
      }
    }

    return new Response(JSON.stringify({ text, duration_seconds: approxSeconds }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error('voice-transcribe error:', e);
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}));
