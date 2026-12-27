import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import {
  getCorsHeaders,
  handleCorsPreflight, jsonResponse, errorResponse,
  authenticateRequest,
  checkRateLimit, createRateLimitResponse, getRateLimitIdentifier, RATE_LIMITS,
  parseBody, z,
} from "../_shared/mod.ts";
import { fetchWithTimeout, withRetry } from "../_shared/retry.ts";
import { webhookTargetError } from "../_shared/scheduleTarget.ts";
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

const WHISPER_MODEL = 'openai/whisper-large-v3-turbo';
const WHISPER_TIMEOUT_MS = 30000;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

/** Lê o corpo até o teto; `null` quando passa dele, sem carregar o resto na memória. */
async function lerAteOTeto(resp: Response): Promise<Uint8Array | null> {
  if (Number(resp.headers.get('content-length') ?? 0) > MAX_AUDIO_BYTES) {
    await resp.body?.cancel();
    return null;
  }
  const partes: Uint8Array[] = [];
  let total = 0;
  const leitor = resp.body?.getReader();
  while (leitor) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_AUDIO_BYTES) {
      await leitor.cancel();
      return null;
    }
    partes.push(value);
  }
  const bytes = new Uint8Array(total);
  let inicio = 0;
  for (const parte of partes) {
    bytes.set(parte, inicio);
    inicio += parte.byteLength;
  }
  return bytes;
}

const TranscribeInput = z.object({
  action: z.enum(['transcribe', 'translate']).default('transcribe'),
  audio_base64: z.string().min(100).optional(),
  audio_url: z.string().url().optional(),
  language: z.string().min(2).max(5).default('pt'),
  format: z.enum(['text', 'srt', 'vtt', 'json']).default('text'),
}).refine(d => d.audio_base64 || d.audio_url, {
  message: 'Either audio_base64 or audio_url is required',
});

serve(handlerComTelemetria('audio-transcribe', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;
    const { user } = auth;

    const identifier = getRateLimitIdentifier(req, user.id);
    const rateCheck = checkRateLimit(identifier, RATE_LIMITS.heavy);
    if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

    const parsed = await parseBody(req, TranscribeInput);
    if (parsed.error) return parsed.error;
    const { action, audio_base64, audio_url, language, format } = parsed.data;

    const hfToken = Deno.env.get('HF_API_TOKEN');
    if (!hfToken) return errorResponse(req, 'HF_API_TOKEN not configured', 503);

    let audioBytes: Uint8Array;

    if (audio_base64) {
      const raw = atob(audio_base64);
      audioBytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) audioBytes[i] = raw.charCodeAt(i);
    } else if (audio_url) {
      // Só https público; redirecionamento não é seguido porque pularia esta conferência.
      if (webhookTargetError(audio_url, undefined)) {
        return errorResponse(req, 'audio_url não permitida', 400);
      }
      const resp = await fetchWithTimeout(audio_url, { redirect: 'manual' });
      const tipo = resp.headers.get('content-type') ?? '';
      if (!resp.ok || /^text\/|json|html/i.test(tipo)) {
        await resp.body?.cancel();
        return errorResponse(req, 'audio_url não devolveu um arquivo de áudio', 400);
      }
      const baixado = await lerAteOTeto(resp);
      if (!baixado) return errorResponse(req, 'Audio file exceeds 25MB limit', 413);
      audioBytes = baixado;
    } else {
      return errorResponse(req, 'No audio provided', 400);
    }

    if (audioBytes.length > MAX_AUDIO_BYTES) {
      return errorResponse(req, 'Audio file exceeds 25MB limit', 413);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), WHISPER_TIMEOUT_MS);

    try {
      const hfUrl = `https://router.huggingface.co/hf-inference/models/${WHISPER_MODEL}`;
      const resp = await withRetry(() => fetch(hfUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${hfToken}`,
          'Content-Type': 'audio/wav',
        },
        body: audioBytes,
        signal: controller.signal,
      }), { attempts: 2, baseMs: 500, capMs: 4000, signal: controller.signal });
      clearTimeout(timeout);

      if (!resp.ok) {
        const errText = await resp.text();
        return errorResponse(req, `Whisper API error: ${errText}`, resp.status);
      }

      const result = await resp.json();
      const text = (result as Record<string, string>).text || '';

      return jsonResponse(req, {
        text: text.trim(),
        language,
        action,
        format,
        model: WHISPER_MODEL,
        audio_size_bytes: audioBytes.length,
      });
    } finally {
      clearTimeout(timeout);
    }

  } catch (error: unknown) {
    console.error('audio-transcribe error:', error);
    return errorResponse(req, 'Internal server error', 500);
  }
}));
