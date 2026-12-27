import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { encode as paraBase64 } from 'https://deno.land/std@0.168.0/encoding/base64.ts';
import {
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  authenticateRequest,
  exigirCota,
  RATE_LIMITS,
  parseBody,
  z,
} from '../_shared/mod.ts';
import { fetchWithTimeout, withRetry } from '../_shared/retry.ts';
import { baixarDeFora } from '../_shared/baixarDeFora.ts';
import { legenda, tipoDoAudio, type TrechoFalado } from './formatos.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

const WHISPER_MODEL = 'openai/whisper-large-v3-turbo';
const WHISPER_TIMEOUT_MS = 30000;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

const TranscribeInput = z
  .object({
    action: z.enum(['transcribe', 'translate']).default('transcribe'),
    audio_base64: z.string().min(100).optional(),
    audio_url: z.string().url().optional(),
    // Dica de quem envia; o endpoint só recebe o áudio e o Whisper reconhece o idioma sozinho.
    language: z.string().min(2).max(5).optional(),
    format: z.enum(['text', 'srt', 'vtt', 'json']).default('text'),
  })
  .refine((d) => d.audio_base64 || d.audio_url, {
    message: 'Either audio_base64 or audio_url is required',
  });

/**
 * O Whisper turbo não foi treinado para traduzir: a tradução é um segundo passo, pelo gateway, com o
 * orçamento e o registro de consumo dele. Nulo quando não há tradução para entregar.
 */
async function traduzirParaIngles(
  req: Request,
  workspaceId: string | null,
  texto: string,
): Promise<string | null> {
  const resp = await fetchWithTimeout(`${Deno.env.get('SUPABASE_URL')}/functions/v1/llm-gateway`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: req.headers.get('Authorization')!,
      apikey: Deno.env.get('SUPABASE_ANON_KEY')!,
      'x-caller-function': 'audio-transcribe',
    },
    body: JSON.stringify({
      model: 'google/gemini-2.5-flash',
      messages: [
        {
          role: 'system',
          content:
            'Translate the transcription to English. Keep line breaks, subtitle numbers and timestamps exactly as they are. Reply only with the translation.',
        },
        { role: 'user', content: texto },
      ],
      temperature: 0,
      max_tokens: 8000,
      workspace_id: workspaceId,
    }),
    timeoutMs: 60_000,
  });
  if (!resp.ok) {
    console.error('audio-transcribe: llm-gateway respondeu', resp.status);
    await resp.body?.cancel();
    return null;
  }
  const { content } = (await resp.json()) as { content?: unknown };
  return typeof content === 'string' && content.trim() ? content.trim() : null;
}

serve(
  handlerComTelemetria('audio-transcribe', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    try {
      const auth = await authenticateRequest(req);
      if (auth.error) return auth.error;
      const { user } = auth;

      const recusa = await exigirCota(
        req,
        auth.supabase,
        { ...RATE_LIMITS.heavy, name: 'audio-transcribe' },
        user.id,
      );
      if (recusa) return recusa;

      const parsed = await parseBody(req, TranscribeInput);
      if (parsed.error) return parsed.error;
      const { action, audio_base64, audio_url, format } = parsed.data;

      const hfToken = Deno.env.get('HF_API_TOKEN');
      if (!hfToken) return errorResponse(req, 'HF_API_TOKEN not configured', 503);

      let audioBytes: Uint8Array<ArrayBuffer>;

      if (audio_base64) {
        const raw = atob(audio_base64);
        audioBytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) audioBytes[i] = raw.charCodeAt(i);
      } else if (audio_url) {
        const { bytes, erro } = await baixarDeFora(audio_url, MAX_AUDIO_BYTES);
        if (erro === 'tamanho') return errorResponse(req, 'Audio file exceeds 25MB limit', 413);
        if (!bytes) return errorResponse(req, `audio_url recusada (${erro})`, 400);
        audioBytes = bytes;
      } else {
        return errorResponse(req, 'No audio provided', 400);
      }

      if (audioBytes.length > MAX_AUDIO_BYTES) {
        return errorResponse(req, 'Audio file exceeds 25MB limit', 413);
      }

      const { data: budget } = await auth.supabaseAdmin.rpc('check_budget', {
        p_workspace_id: auth.workspaceId,
      });
      if (budget?.configured && !budget.allowed) {
        return jsonResponse(
          req,
          { error: 'Orçamento do workspace esgotado', reason: budget.reason },
          402,
        );
      }

      // Legenda precisa dos tempos, e parâmetro só vai em JSON; sem ela, os bytes crus bastam.
      const comTempos = format === 'srt' || format === 'vtt';
      const tipo = tipoDoAudio(audioBytes);

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), WHISPER_TIMEOUT_MS);

      try {
        const hfUrl = `https://router.huggingface.co/hf-inference/models/${WHISPER_MODEL}`;
        const resp = await withRetry(
          () =>
            fetch(hfUrl, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${hfToken}`,
                'Content-Type': comTempos ? 'application/json' : tipo,
              },
              body: comTempos
                ? JSON.stringify({
                    inputs: paraBase64(audioBytes.buffer),
                    parameters: { return_timestamps: true },
                  })
                : audioBytes,
              signal: controller.signal,
            }),
          { attempts: 2, baseMs: 500, capMs: 4000, signal: controller.signal },
        );
        clearTimeout(timeout);

        if (!resp.ok) {
          const errText = await resp.text();
          return errorResponse(req, `Whisper API error: ${errText}`, resp.status);
        }

        const result = await resp.json();
        const { text = '', chunks } = result as { text?: string; chunks?: TrechoFalado[] };

        // O Whisper não devolve tokens nem preço. `cost_usd` vai 0 e não nulo porque o gatilho
        // `update_budget_on_usage` soma o valor direto: nulo apagaria o gasto já somado.
        const { error: usageError } = await auth.supabaseAdmin.from('usage_records').insert({
          workspace_id: auth.workspaceId,
          user_id: user.id,
          record_type: 'llm_call',
          tokens: null,
          cost_usd: 0,
          metadata: {
            model: WHISPER_MODEL,
            provider: 'huggingface',
            caller: 'audio-transcribe',
            audio_size_bytes: audioBytes.length,
            cost_unknown: true,
          },
        });
        if (usageError) {
          console.error('audio-transcribe: consumo não registrado:', usageError.message);
        }

        let saida = text.trim();
        if (comTempos) {
          const montada = legenda(chunks ?? [], format as 'srt' | 'vtt');
          if (!montada) {
            return jsonResponse(
              req,
              { error: 'O modelo não devolveu os tempos da fala; tente em texto' },
              502,
            );
          }
          saida = montada;
        }
        if (action === 'translate' && saida) {
          const traduzida = await traduzirParaIngles(req, auth.workspaceId, saida);
          if (traduzida === null) {
            return jsonResponse(
              req,
              { error: 'O áudio foi transcrito, mas a tradução falhou. Tente de novo.' },
              502,
            );
          }
          saida = traduzida;
        }

        return jsonResponse(req, {
          text: saida,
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
  }),
);
