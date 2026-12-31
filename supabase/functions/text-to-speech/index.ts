import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  handleCorsPreflight,
  errorResponse,
  getCorsHeaders,
  authenticateRequest,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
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
    // Teto global: o contador acima vive no isolate.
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
    const { text, language } = parsed.data;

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
      const cors = getCorsHeaders(req);

      // A sintese e paga por caractere. Sem preco tabelado aqui, grava custo
      // zero marcado como desconhecido para o gasto nao sumir do relatorio.
      const admin = (auth as { supabaseAdmin?: { from: (t: string) => { insert: (r: unknown) => PromiseLike<{ error: unknown }> } } })
        .supabaseAdmin;
      if (admin && auth.workspaceId) {
        try {
          const { error } = await admin.from('usage_records').insert({
            workspace_id: auth.workspaceId,
            agent_id: null,
            user_id: user.id,
            record_type: 'llm_call',
            tokens: text.length,
            cost_usd: 0,
            metadata: {
              model,
              provider: 'huggingface',
              caller: 'text-to-speech',
              cost_unknown: true,
              characters: text.length,
            },
          });
          if (error) console.error('[text-to-speech] falha ao gravar usage_records', error);
        } catch (err) {
          console.error('[text-to-speech] falha ao gravar usage_records', err);
        }
      }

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
