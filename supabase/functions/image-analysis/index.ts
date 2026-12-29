import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { fetchWithTimeout } from "../_shared/retry.ts";
import { fetchPublic, UrlGuardError } from "../_shared/urlGuard.ts";
import {
  getCorsHeaders,
  handleCorsPreflight, jsonResponse, errorResponse,
  authenticateRequest,
  checkRateLimit, createRateLimitResponse, getRateLimitIdentifier, RATE_LIMITS,
  parseBody, z,
} from "../_shared/mod.ts";
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { sharedRateLimitResponse } from '../_shared/rate-limiter-db.ts';

/**
 * Descobre o MIME pelos bytes. Rotulo fixo `image/jpeg` fazia HEIC/AVIF/PNG
 * chegarem ao modelo com tipo errado e a analise falhava sem explicar.
 */
function detectImageMime(bytes: Uint8Array, declared?: string): string {
  const at = (i: number) => bytes[i] ?? 0;
  if (bytes.length >= 12 && at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return 'image/png';
  if (bytes.length >= 3 && at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'image/jpeg';
  if (bytes.length >= 6 && at(0) === 0x47 && at(1) === 0x49 && at(2) === 0x46) return 'image/gif';
  if (bytes.length >= 12 && at(0) === 0x52 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x46 &&
      at(8) === 0x57 && at(9) === 0x45 && at(10) === 0x42 && at(11) === 0x50) return 'image/webp';
  // HEIC/HEIF/AVIF: caixa `ftyp` no byte 4
  if (bytes.length >= 12 && at(4) === 0x66 && at(5) === 0x74 && at(6) === 0x79 && at(7) === 0x70) {
    if (at(8) === 0x61 && at(9) === 0x76 && at(10) === 0x69 && at(11) === 0x66) return 'image/avif';
    return 'image/heic';
  }
  if (declared && /^image\//i.test(declared)) return declared;
  return 'image/jpeg';
}

const ImageInput = z.object({
  action: z.enum(['analyze', 'classify', 'nsfw_check', 'mockup', 'compare']).default('analyze'),
  image_base64: z.string().min(100).optional(),
  image_url: z.string().url().optional(),
  prompt: z.string().max(2000).optional(),
  categories: z.array(z.string()).optional(),
}).refine(d => d.image_base64 || d.image_url, {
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

serve(handlerComTelemetria('image-analysis', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;
    const { user } = auth;

    const identifier = getRateLimitIdentifier(req, user.id);
    const rateCheck = checkRateLimit(identifier, RATE_LIMITS.standard);
    if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));
    // Teto global: o contador acima vive no isolate.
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

    let imageBytes: Uint8Array;
    if (image_base64) {
      const raw = atob(image_base64);
      imageBytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) imageBytes[i] = raw.charCodeAt(i);
    } else if (image_url) {
      // A URL vem do usuario: so destino publico, com teto de tamanho.
      let resp: Response;
      try {
        resp = await fetchPublic(image_url, { maxBytes: 10 * 1024 * 1024 });
      } catch (err) {
        if (err instanceof UrlGuardError) {
          const status = err.code === 'too_large' ? 413 : 400;
          return errorResponse(req, `URL de imagem recusada: ${err.message}`, status);
        }
        return errorResponse(req, 'Falha ao baixar a imagem', 400);
      }
      if (!resp.ok) return errorResponse(req, `Failed to fetch image`, 400);
      imageBytes = new Uint8Array(await resp.arrayBuffer());
    } else {
      return errorResponse(req, 'No image provided', 400);
    }

    // Route to appropriate HF model based on action
    let result: unknown;
    let modelUsed: string;

    switch (action) {
      case 'nsfw_check': {
        modelUsed = 'Falconsai/nsfw_image_detection';
        const resp = await fetchWithTimeout('https://router.huggingface.co/hf-inference/models/Falconsai/nsfw_image_detection', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${hfToken}` },
          // deno/TS: `Uint8Array<ArrayBufferLike>` nao esta em `BodyInit`; o runtime aceita.
          body: imageBytes as unknown as BodyInit,
        });
        if (!resp.ok) return errorResponse(req, `HuggingFace recusou a chamada (${resp.status})`, 502);
        result = await resp.json();
        break;
      }
      case 'classify': {
        const model = 'google/vit-base-patch16-224';
        modelUsed = model;
        const resp = await fetchWithTimeout(`https://router.huggingface.co/hf-inference/models/${model}`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${hfToken}` },
          // deno/TS: `Uint8Array<ArrayBufferLike>` nao esta em `BodyInit`; o runtime aceita.
          body: imageBytes as unknown as BodyInit,
        });
        if (!resp.ok) return errorResponse(req, `HuggingFace recusou a chamada (${resp.status})`, 502);
        const labels = await resp.json();
        // `categories` restringe o vocabulario: sem ele a classificacao devolve o
        // topo do ImageNet inteiro; com ele so os rotulos pedidos sobrevivem.
        result = restrictToCategories(labels, categories);
        break;
      }
      default: {
        // Vision LLM analysis
        const resp = await fetchWithTimeout('https://router.huggingface.co/v1/chat/completions', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${hfToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'ibm-granite/granite-vision-3.3-2b',
            messages: [{ role: 'user', content: [
              { type: 'text', text: visionPrompt(prompt, categories) },
              { type: 'image_url', image_url: { url: `data:${detectImageMime(imageBytes)};base64,${image_base64 || btoa(Array.from(imageBytes, (b) => String.fromCharCode(b)).join(''))}` } },
            ]}],
            max_tokens: 2048,
          }),
        });
        modelUsed = 'ibm-granite/granite-vision-3.3-2b';
        if (!resp.ok) return errorResponse(req, `HuggingFace recusou a chamada (${resp.status})`, 502);
        const data = await resp.json();
        result = { analysis: (data as Record<string, Array<Record<string, Record<string, string>>>>).choices?.[0]?.message?.content };
        break;
      }
    }

    return jsonResponse(req, { action, result, model_used: modelUsed });

  } catch (error: unknown) {
    console.error('image-analysis error:', error);
    return errorResponse(req, 'Internal server error', 500);
  }
}));
