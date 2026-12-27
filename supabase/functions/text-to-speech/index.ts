import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { encode as paraBase64 } from 'https://deno.land/std@0.168.0/encoding/base64.ts';
import {
  handleCorsPreflight,
  errorResponse,
  getCorsHeaders,
  authenticateRequest,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  jsonResponse,
  parseBody,
  z,
} from '../_shared/mod.ts';
import { withRetry } from '../_shared/retry.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { sharedRateLimitResponse } from '../_shared/rate-limiter-db.ts';

const TTS_MODELS: Record<string, string> = {
  pt: 'facebook/mms-tts-por',
  en: 'facebook/mms-tts-eng',
  es: 'facebook/mms-tts-spa',
};
const TTS_TIMEOUT_MS = 15000;

const TTSInput = z.object({
  text: z.string().min(1).max(5000),
  language: z.enum(['pt', 'en', 'es']).default('pt'),
  // `base64` devolve JSON com `audio_base64`: é o que a ferramenta do smolagent-runtime pede.
  return_format: z.enum(['binary', 'base64']).default('binary'),
});

serve(handlerComTelemetria('text-to-speech', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;
    const { user } = auth;

    const identifier = getRateLimitIdentifier(req, user.id);
    const rateCheck = checkRateLimit(identifier, RATE_LIMITS.heavy);
    if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));
    // Teto global: o contador acima é por isolate.
    const limited = await sharedRateLimitResponse(
      auth.supabase,
      user.id,
      'text-to-speech',
      RATE_LIMITS.heavy,
      getCorsHeaders(req),
    );
    if (limited) return limited;

    const parsed = await parseBody(req, TTSInput);
    if (parsed.error) return parsed.error;
    const { text, language, return_format } = parsed.data;

    const hfToken = Deno.env.get('HF_API_TOKEN');
    if (!hfToken) return errorResponse(req, 'HF_API_TOKEN not configured', 503);

    const model = TTS_MODELS[language];
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TTS_TIMEOUT_MS);

    try {
      const resp = await withRetry(
        () =>
          fetch(`https://router.huggingface.co/hf-inference/models/${model}`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${hfToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ inputs: text }),
            signal: controller.signal,
          }),
        { attempts: 2, baseMs: 400, capMs: 3000, signal: controller.signal },
      );
      clearTimeout(timeout);

      if (!resp.ok) {
        const errText = await resp.text();
        return errorResponse(req, `TTS API error: ${errText}`, resp.status);
      }

      const audioBuffer = await resp.arrayBuffer();

      // O HF não devolve tokens nem preço. `cost_usd` vai 0 e não null porque o gatilho
      // `update_budget_on_usage` soma o valor direto (null apagaria o gasto do orçamento).
      const { error: usageError } = await auth.supabaseAdmin.from('usage_records').insert({
        workspace_id: auth.workspaceId,
        user_id: user.id,
        record_type: 'llm_call',
        tokens: null,
        cost_usd: 0,
        metadata: {
          model,
          provider: 'huggingface',
          caller: 'text-to-speech',
          input_chars: text.length,
          cost_unknown: true,
        },
      });
      if (usageError) {
        console.error('text-to-speech: falha ao gravar usage_records', usageError.message);
      }

      if (return_format === 'base64') {
        return jsonResponse(req, {
          audio_base64: paraBase64(audioBuffer),
          mime_type: 'audio/wav',
        });
      }

      const cors = getCorsHeaders(req);
      return new Response(audioBuffer, {
        headers: {
          ...cors,
          // functions-js só entrega Blob para octet-stream/pdf; `audio/*` é lido como texto.
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(audioBuffer.byteLength),
        },
      });
    } finally {
      clearTimeout(timeout);
    }
  } catch (error: unknown) {
    console.error('text-to-speech error:', error);
    return errorResponse(req, 'Internal server error', 500);
  }
}));
