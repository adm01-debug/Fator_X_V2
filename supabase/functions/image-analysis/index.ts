import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
// Converter a imagem com spread dentro do `btoa` estoura a pilha acima de ~125 KB.
import { encode as paraBase64 } from 'https://deno.land/std@0.168.0/encoding/base64.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  authenticateRequest,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  parseBody,
  z,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { sharedRateLimitResponse } from '../_shared/rate-limiter-db.ts';
import { registrarConsumoLlm } from '../_shared/ai-provider.ts';
import { fetchPublic, UrlGuardError } from '../_shared/urlGuard.ts';
import { detectFileType } from '../_shared/magic-bytes.ts';

const IMAGE_FETCH_TIMEOUT_MS = 15000;
const IMAGE_MAX_BYTES = 10 * 1024 * 1024;

const ImageInput = z
  .object({
    // Sem `mockup`/`compare`: nenhuma era implementada aqui (mockup é a edge product-mockup).
    action: z.enum(['analyze', 'classify', 'nsfw_check']).default('analyze'),
    image_base64: z.string().min(100).optional(),
    image_url: z.string().url().optional(),
    prompt: z.string().max(2000).optional(),
    categories: z.array(z.string()).optional(),
  })
  .refine((d) => d.image_base64 || d.image_url, {
    message: 'Either image_base64 or image_url is required',
  });

/** Texto enviado ao LLM de visao; `categories` vira o vocabulario fechado da resposta. */
function visionPrompt(prompt: string | undefined, categories: string[] | undefined): string {
  const base = prompt || 'Analyze this image in detail.';
  if (!categories || categories.length === 0) return base;
  return `${base}\n\nRespond with exactly one of these categories: ${categories.join(', ')}.`;
}

/**
 * Filtra o resultado do classificador de imagem pelos rotulos pedidos pelo cliente.
 * HF devolve `[{ label, score }]`; sem `categories` o resultado passa intacto.
 */
function restrictToCategories(labels: unknown, categories: string[] | undefined): unknown {
  if (!categories || categories.length === 0 || !Array.isArray(labels)) return labels;
  const wanted = new Set(categories.map((c) => c.trim().toLowerCase()));
  const kept = labels.filter((item) => {
    const label = (item as { label?: unknown }).label;
    return typeof label === 'string' && wanted.has(label.trim().toLowerCase());
  });
  return kept;
}

serve(
  handlerComTelemetria('image-analysis', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    try {
      const auth = await authenticateRequest(req);
      if (auth.error) return auth.error;
      const { user } = auth;

      const identifier = getRateLimitIdentifier(req, user.id);
      const rateCheck = checkRateLimit(identifier, RATE_LIMITS.standard);
      if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));
      // Teto global: o contador acima é por isolate.
      const limited = await sharedRateLimitResponse(
        auth.supabase,
        user.id,
        'image-analysis',
        RATE_LIMITS.standard,
        getCorsHeaders(req),
      );
      if (limited) return limited;

      const parsed = await parseBody(req, ImageInput);
      if (parsed.error) return parsed.error;
      const { action, image_base64, image_url, prompt, categories } = parsed.data;

      const hfToken = Deno.env.get('HF_API_TOKEN');
      if (!hfToken) return errorResponse(req, 'HF_API_TOKEN not configured', 503);

      // Chamada paga: respeita o hard stop do orçamento do workspace (mesma RPC do llm-gateway).
      const { data: budget, error: budgetError } = await auth.supabase.rpc('check_budget', {
        p_workspace_id: auth.workspaceId,
      });
      if (budgetError) console.error('image-analysis: check_budget falhou', budgetError.message);
      if (budget?.configured && !budget.allowed) {
        return errorResponse(req, `Budget exceeded: ${budget.reason}`, 402);
      }

      let imageBytes: Uint8Array;
      if (image_base64) {
        const raw = atob(image_base64);
        imageBytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) imageBytes[i] = raw.charCodeAt(i);
      } else if (image_url) {
        try {
          const resp = await fetchPublic(image_url, {
            timeoutMs: IMAGE_FETCH_TIMEOUT_MS,
            maxBytes: IMAGE_MAX_BYTES,
          });
          if (!resp.ok) return errorResponse(req, `Failed to fetch image`, 400);
          imageBytes = new Uint8Array(await resp.arrayBuffer());
        } catch (error) {
          if (error instanceof UrlGuardError) {
            const status = error.code === 'too_large' ? 413 : 400;
            return errorResponse(req, `Failed to fetch image: ${error.message}`, status);
          }
          throw error;
        }
      } else {
        return errorResponse(req, 'No image provided', 400);
      }

      // Route to appropriate HF model based on action
      let result: unknown;
      let modelUsed: string;

      switch (action) {
        case 'nsfw_check': {
          modelUsed = 'Falconsai/nsfw_image_detection';
          const resp = await fetchWithTimeout(
            'https://router.huggingface.co/hf-inference/models/Falconsai/nsfw_image_detection',
            {
              method: 'POST',
              headers: { Authorization: `Bearer ${hfToken}` },
              // deno/TS: `Uint8Array<ArrayBufferLike>` nao esta em `BodyInit`; o runtime aceita.
              body: imageBytes as unknown as BodyInit,
            },
          );
          if (!resp.ok)
            return errorResponse(req, `HuggingFace recusou a chamada (${resp.status})`, 502);
          result = await resp.json();
          break;
        }
        case 'classify': {
          const model = 'google/vit-base-patch16-224';
          modelUsed = model;
          const resp = await fetchWithTimeout(
            `https://router.huggingface.co/hf-inference/models/${model}`,
            {
              method: 'POST',
              headers: { Authorization: `Bearer ${hfToken}` },
              // deno/TS: `Uint8Array<ArrayBufferLike>` nao esta em `BodyInit`; o runtime aceita.
              body: imageBytes as unknown as BodyInit,
            },
          );
          if (!resp.ok)
            return errorResponse(req, `HuggingFace recusou a chamada (${resp.status})`, 502);
          const labels = await resp.json();
          // `categories` restringe o vocabulario: sem ele a classificacao devolve o
          // topo do ImageNet inteiro; com ele so os rotulos pedidos sobrevivem.
          result = restrictToCategories(labels, categories);
          break;
        }
        default: {
          // Vision LLM analysis
          // Só MIME de imagem: HEIC/AVIF casam com a assinatura `ftyp` e sairiam como video/mp4.
          const detectado = detectFileType(imageBytes)?.mime;
          const mime = detectado?.startsWith('image/') ? detectado : 'image/jpeg';
          const resp = await fetchWithTimeout('https://router.huggingface.co/v1/chat/completions', {
            method: 'POST',
            headers: { Authorization: `Bearer ${hfToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: 'ibm-granite/granite-vision-3.3-2b',
              messages: [
                {
                  role: 'user',
                  content: [
                    { type: 'text', text: visionPrompt(prompt, categories) },
                    {
                      type: 'image_url',
                      image_url: {
                        url: `data:${mime};base64,${image_base64 || paraBase64(imageBytes.buffer as ArrayBuffer)}`,
                      },
                    },
                  ],
                },
              ],
              max_tokens: 2048,
            }),
          });
          modelUsed = 'ibm-granite/granite-vision-3.3-2b';
          if (!resp.ok)
            return errorResponse(req, `HuggingFace recusou a chamada (${resp.status})`, 502);
          const data = await resp.json();
          await registrarConsumoLlm(
            auth.supabaseAdmin,
            {
              caller: 'image-analysis',
              workspaceId: auth.workspaceId,
              userId: user.id,
              provider: 'huggingface',
            },
            modelUsed,
            data.usage,
          );
          result = {
            analysis: (data as Record<string, Array<Record<string, Record<string, string>>>>)
              .choices?.[0]?.message?.content,
          };
          break;
        }
      }

      return jsonResponse(req, { action, result, model_used: modelUsed });
    } catch (error: unknown) {
      console.error('image-analysis error:', error);
      return errorResponse(req, 'Internal server error', 500);
    }
  }),
);
