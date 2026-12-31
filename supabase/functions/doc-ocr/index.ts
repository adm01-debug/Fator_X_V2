import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import {
  getCorsHeaders,
  handleCorsPreflight, jsonResponse, errorResponse,
  authenticateRequest,
  checkRateLimit, createRateLimitResponse, getRateLimitIdentifier, RATE_LIMITS,
  parseBody, z,
} from "../_shared/mod.ts";
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { fetchPublic, UrlGuardError } from '../_shared/urlGuard.ts';
import { sharedRateLimitResponse } from '../_shared/rate-limiter-db.ts';

const OCR_MODEL = 'ibm-granite/granite-vision-3.3-2b';
const OCR_TIMEOUT_MS = 30000;
const IMAGE_FETCH_TIMEOUT_MS = 15000;
const IMAGE_MAX_BYTES = 10 * 1024 * 1024;

/** Base64 em blocos: espalhar a imagem inteira em `fromCharCode` estoura a pilha. */
function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

const OcrInput = z.object({
  action: z.enum(['ocr', 'describe', 'extract_table', 'extract_fields']).default('ocr'),
  image_base64: z.string().min(100).optional(),
  image_url: z.string().url().optional(),
  prompt: z.string().max(2000).optional(),
  fields: z.array(z.string()).optional(),
}).refine(d => d.image_base64 || d.image_url, {
  message: 'Either image_base64 or image_url is required',
});

serve(handlerComTelemetria('doc-ocr', async (req) => {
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
      'doc-ocr',
      RATE_LIMITS.heavy,
      getCorsHeaders(req),
    );
    if (limited) return limited;

    const parsed = await parseBody(req, OcrInput);
    if (parsed.error) return parsed.error;
    const { action, image_base64, image_url, prompt, fields } = parsed.data;

    const hfToken = Deno.env.get('HF_API_TOKEN');
    if (!hfToken) return errorResponse(req, 'HF_API_TOKEN not configured', 503);

    // Chamada paga: respeita o hard stop do orçamento do workspace (mesma RPC do llm-gateway).
    const { data: budget, error: budgetError } = await auth.supabase.rpc('check_budget', {
      p_workspace_id: auth.workspaceId,
    });
    if (budgetError) console.error('doc-ocr: check_budget falhou', budgetError.message);
    if (budget?.configured && !budget.allowed) {
      return errorResponse(req, `Budget exceeded: ${budget.reason}`, 402);
    }

    // Build prompt based on action
    let systemPrompt = '';
    switch (action) {
      case 'ocr':
        systemPrompt = 'Extract ALL text from this document image. Preserve the original layout and formatting.';
        break;
      case 'describe':
        systemPrompt = prompt || 'Describe this image in detail.';
        break;
      case 'extract_table':
        systemPrompt = 'Extract all tables from this document image. Return as markdown tables.';
        break;
      case 'extract_fields':
        systemPrompt = `Extract these specific fields from the document: ${(fields || []).join(', ')}. Return as JSON.`;
        break;
    }

    // Prepare image content
    let imageContent: string;
    if (image_base64) {
      imageContent = image_base64;
    } else if (image_url) {
      // URL vem do usuário: só pelo guarda anti-SSRF, com teto de tempo e de bytes.
      try {
        const resp = await fetchPublic(image_url, {
          timeoutMs: IMAGE_FETCH_TIMEOUT_MS,
          maxBytes: IMAGE_MAX_BYTES,
        });
        if (!resp.ok) return errorResponse(req, `Failed to fetch image: ${resp.status}`, 400);
        imageContent = toBase64(new Uint8Array(await resp.arrayBuffer()));
      } catch (error) {
        if (error instanceof UrlGuardError) {
          return errorResponse(req, `Failed to fetch image: ${error.message}`, 400);
        }
        throw error;
      }
    } else {
      return errorResponse(req, 'No image provided', 400);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), OCR_TIMEOUT_MS);

    try {
      const resp = await fetch(`https://router.huggingface.co/v1/chat/completions`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${hfToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: OCR_MODEL,
          messages: [{
            role: 'user',
            content: [
              { type: 'text', text: systemPrompt },
              { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${imageContent}` } },
            ],
          }],
          max_tokens: 4096,
          temperature: 0.1,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!resp.ok) {
        const errText = await resp.text();
        return errorResponse(req, `OCR API error: ${errText}`, resp.status);
      }

      const result = await resp.json();
      // Consumo da chamada paga. Sem preço publicado para o modelo: custo fica nulo.
      const usage = (result as { usage?: Record<string, number> }).usage;
      const { error: usageError } = await auth.supabaseAdmin.from('usage_records').insert({
        workspace_id: auth.workspaceId,
        user_id: user.id,
        record_type: 'llm_call',
        tokens: usage?.total_tokens ?? null,
        cost_usd: null,
        metadata: {
          model: OCR_MODEL,
          provider: 'huggingface',
          caller: 'doc-ocr',
          action,
          prompt_tokens: usage?.prompt_tokens ?? null,
          completion_tokens: usage?.completion_tokens ?? null,
        },
      });
      if (usageError) console.error('doc-ocr: falha ao gravar usage_records', usageError.message);
      const text = (result as Record<string, unknown[]>).choices?.[0] &&
        ((result as Record<string, Array<Record<string, Record<string, string>>>>).choices[0].message?.content || '');

      return jsonResponse(req, {
        text,
        action,
        model: OCR_MODEL,
      });
    } finally {
      clearTimeout(timeout);
    }

  } catch (error: unknown) {
    console.error('doc-ocr error:', error);
    return errorResponse(req, 'Internal server error', 500);
  }
}));
