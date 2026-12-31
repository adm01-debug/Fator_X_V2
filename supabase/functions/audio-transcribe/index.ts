import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import {
  getCorsHeaders,
  handleCorsPreflight, jsonResponse, errorResponse,
  authenticateRequest,
  checkRateLimit, createRateLimitResponse, getRateLimitIdentifier, RATE_LIMITS,
  parseBody, z,
} from "../_shared/mod.ts";
import { withRetry } from "../_shared/retry.ts";
import { fetchPublic, UrlGuardError } from "../_shared/urlGuard.ts";
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { sharedRateLimitResponse } from '../_shared/rate-limiter-db.ts';

const WHISPER_MODEL = 'openai/whisper-large-v3-turbo';
const WHISPER_TIMEOUT_MS = 30000;

/**
 * Descobre o content-type pelos bytes. O cabecalho fixo `audio/wav` fazia o
 * Whisper receber mp3/flac/ogg rotulados de wav.
 */
function detectAudioMime(bytes: Uint8Array): string {
  const at = (i: number) => bytes[i] ?? 0;
  // ID3v2 (mp3 com tag)
  if (bytes.length >= 3 && at(0) === 0x49 && at(1) === 0x44 && at(2) === 0x33) return 'audio/mpeg';
  // frame mp3 sem tag: 0xFF 0xEx/0xFx
  if (bytes.length >= 2 && at(0) === 0xff && (at(1) & 0xe0) === 0xe0) return 'audio/mpeg';
  if (bytes.length >= 4 && at(0) === 0x66 && at(1) === 0x4c && at(2) === 0x61 && at(3) === 0x43) return 'audio/flac';
  if (bytes.length >= 4 && at(0) === 0x4f && at(1) === 0x67 && at(2) === 0x67 && at(3) === 0x53) return 'audio/ogg';
  if (bytes.length >= 12 && at(4) === 0x66 && at(5) === 0x74 && at(6) === 0x79 && at(7) === 0x70) return 'audio/mp4';
  // webm/ebml
  if (bytes.length >= 4 && at(0) === 0x1a && at(1) === 0x45 && at(2) === 0xdf && at(3) === 0xa3) return 'audio/webm';
  return 'audio/wav';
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

/**
 * Registra no orcamento a chamada paga do Whisper. Na mesma linha `usage_records`
 * que as demais edges usam; `cost_unknown` avisa o relatorio de gasto que o valor
 * real ainda nao tem tabela de preco. Nunca lanca: consumo nao derruba a resposta.
 */
async function registrarConsumoAudio(
  auth: { workspaceId?: string | null; user?: { id?: string } | null; supabaseAdmin?: unknown },
  bytes: number,
): Promise<void> {
  const db = auth.supabaseAdmin as { from?: (t: string) => { insert: (r: unknown) => PromiseLike<{ error: unknown }> } } | undefined;
  if (!db?.from || !auth.workspaceId) return;
  try {
    const { error } = await db.from('usage_records').insert({
      workspace_id: auth.workspaceId,
      agent_id: null,
      user_id: auth.user?.id ?? null,
      record_type: 'llm_call',
      tokens: 0,
      cost_usd: 0,
      metadata: {
        model: WHISPER_MODEL,
        provider: 'huggingface',
        caller: 'audio-transcribe',
        cost_unknown: true,
        audio_bytes: bytes,
      },
    });
    if (error) console.error('[audio-transcribe] falha ao gravar usage_records', error);
  } catch (err) {
    console.error('[audio-transcribe] falha ao gravar usage_records', err);
  }
}

serve(handlerComTelemetria('audio-transcribe', async (req) => {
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
      'audio-transcribe',
      RATE_LIMITS.heavy,
      getCorsHeaders(req),
    );
    if (limited) return limited;

    const parsed = await parseBody(req, TranscribeInput);
    if (parsed.error) return parsed.error;
    const { action, audio_base64, audio_url, language, format } = parsed.data;

    // `translate` e `srt`/`vtt` estavam no contrato mas nunca foram chamados: a
    // edge pedia transcricao simples ao Whisper e devolvia o `format` pedido como
    // se tivesse produzido aquilo. Responder 400 e melhor que entregar texto puro
    // rotulado de SRT.
    if (action === 'translate') {
      return errorResponse(req, 'action "translate" ainda nao e suportada', 400);
    }
    if (format === 'srt' || format === 'vtt') {
      return errorResponse(req, `format "${format}" ainda nao e suportado`, 400);
    }

    const hfToken = Deno.env.get('HF_API_TOKEN');
    if (!hfToken) return errorResponse(req, 'HF_API_TOKEN not configured', 503);

    let audioBytes: Uint8Array;

    if (audio_base64) {
      const raw = atob(audio_base64);
      audioBytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) audioBytes[i] = raw.charCodeAt(i);
    } else if (audio_url) {
      // A URL vem do usuario: so destino publico, com teto de tamanho.
      let resp: Response;
      try {
        resp = await fetchPublic(audio_url, { maxBytes: 25 * 1024 * 1024 });
      } catch (err) {
        if (err instanceof UrlGuardError) {
          const status = err.code === 'too_large' ? 413 : 400;
          return errorResponse(req, `URL de audio recusada: ${err.message}`, status);
        }
        return errorResponse(req, 'Falha ao baixar o audio', 400);
      }
      if (!resp.ok) return errorResponse(req, `Failed to fetch audio: ${resp.status}`, 400);
      audioBytes = new Uint8Array(await resp.arrayBuffer());
    } else {
      return errorResponse(req, 'No audio provided', 400);
    }

    if (audioBytes.length > 25 * 1024 * 1024) {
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
          'Content-Type': detectAudioMime(audioBytes),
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

      // A chamada do Whisper e paga e por segundo de audio: sem preco tabelado
      // aqui, grava custo zero marcado como desconhecido em vez de inventar.
      await registrarConsumoAudio(auth, audioBytes.length);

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
