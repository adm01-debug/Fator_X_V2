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
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { baixarDeFora } from '../_shared/baixarDeFora.ts';
import { detectFileType } from '../_shared/magic-bytes.ts';
import { registrarConsumoLlm, type AiUsage } from '../_shared/ai-provider.ts';

const OCR_MODEL = 'ibm-granite/granite-vision-3.3-2b';
const OCR_TIMEOUT_MS = 30000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const OcrInput = z
  .object({
    // `extract_text` é como a ferramenta `extract_document` do smolagent-runtime chama o OCR.
    action: z
      .enum(['ocr', 'extract_text', 'describe', 'extract_table', 'extract_fields'])
      .default('ocr')
      .transform((a) => (a === 'extract_text' ? 'ocr' : a)),
    image_base64: z.string().min(100).optional(),
    image_url: z.string().url().optional(),
    prompt: z.string().max(2000).optional(),
    fields: z.array(z.string()).optional(),
  })
  .refine((d) => d.image_base64 || d.image_url, {
    message: 'Either image_base64 or image_url is required',
  });

/** Tipo da imagem pelos primeiros bytes; nulo quando o conteúdo não é imagem. */
function tipoDaImagem(base64: string): string | null {
  try {
    const inicio = Uint8Array.from(atob(base64.slice(0, 32)), (c) => c.charCodeAt(0));
    const mime = detectFileType(inicio)?.mime ?? '';
    return mime.startsWith('image/') ? mime : null;
  } catch {
    return null;
  }
}

serve(
  handlerComTelemetria('doc-ocr', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    try {
      const auth = await authenticateRequest(req);
      if (auth.error) return auth.error;
      const { user } = auth;

      const recusa = await exigirCota(
        req,
        auth.supabase,
        { ...RATE_LIMITS.heavy, name: 'doc-ocr' },
        user.id,
      );
      if (recusa) return recusa;

      const parsed = await parseBody(req, OcrInput);
      if (parsed.error) return parsed.error;
      const { action, image_base64, image_url, prompt, fields } = parsed.data;

      const hfToken = Deno.env.get('HF_API_TOKEN');
      if (!hfToken) return errorResponse(req, 'HF_API_TOKEN not configured', 503);

      // Chamada paga: respeita o hard stop do orçamento do workspace (mesma RPC do llm-gateway).
      const { data: budget, error: budgetError } = await auth.supabaseAdmin.rpc('check_budget', {
        p_workspace_id: auth.workspaceId,
      });
      if (budgetError) console.error('doc-ocr: check_budget falhou', budgetError.message);
      if (budget?.configured && !budget.allowed) {
        return jsonResponse(
          req,
          { error: 'Orçamento do workspace esgotado', reason: budget.reason },
          402,
        );
      }

      // Build prompt based on action
      let systemPrompt = '';
      switch (action) {
        case 'ocr':
          systemPrompt =
            'Extract ALL text from this document image. Preserve the original layout and formatting.';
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
        // Aceita com ou sem o prefixo `data:`; o tipo de verdade sai dos bytes, abaixo.
        imageContent = image_base64.replace(/^data:[^,]*,/, '');
        if ((imageContent.length * 3) / 4 > MAX_IMAGE_BYTES) {
          return jsonResponse(req, { error: 'A imagem passa de 10 MB' }, 413);
        }
      } else if (image_url) {
        const { bytes, erro } = await baixarDeFora(image_url, MAX_IMAGE_BYTES);
        if (!bytes) {
          return errorResponse(req, `image_url recusada (${erro})`, erro === 'tamanho' ? 413 : 400);
        }
        imageContent = paraBase64(bytes.buffer);
      } else {
        return errorResponse(req, 'No image provided', 400);
      }
      const mime = tipoDaImagem(imageContent);
      if (!mime) {
        return jsonResponse(
          req,
          { error: 'O arquivo não é uma imagem PNG, JPEG, GIF ou WebP' },
          415,
        );
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), OCR_TIMEOUT_MS);

      try {
        const resp = await fetch(`https://router.huggingface.co/v1/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${hfToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: OCR_MODEL,
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: systemPrompt },
                  { type: 'image_url', image_url: { url: `data:${mime};base64,${imageContent}` } },
                ],
              },
            ],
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
        await registrarConsumoLlm(
          auth.supabaseAdmin,
          {
            caller: 'doc-ocr',
            workspaceId: auth.workspaceId,
            userId: user.id,
            provider: 'huggingface',
          },
          OCR_MODEL,
          (result as { usage?: AiUsage }).usage,
        );
        const text =
          (result as Record<string, unknown[]>).choices?.[0] &&
          ((result as Record<string, Array<Record<string, Record<string, string>>>>).choices[0]
            .message?.content ||
            '');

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
  }),
);
