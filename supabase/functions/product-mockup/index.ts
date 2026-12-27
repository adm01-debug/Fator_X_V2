import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
// Converter a imagem com spread dentro do `btoa` estoura a pilha acima de ~125 KB.
import { encode as paraBase64 } from 'https://deno.land/std@0.168.0/encoding/base64.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  handleCorsPreflight,
  getCorsHeaders,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  sharedRateLimitResponse,
  parseBody,
} from '../_shared/mod.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { ProductMockupContracts } from '../_shared/contracts.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

// CORS handled by _shared/cors.ts — dynamic origin whitelist

/**
 * product-mockup — AI-powered product photography pipeline
 *
 * Actions:
 *   generate_mockup  — Full pipeline: segment + new background + logo placement (#51)
 *   upscale          — Enhance image resolution (#52)
 *   inpaint          — Edit specific region of image (#53)
 *   segment          — Segment objects, with one pixel mask each (#54)
 *   remove_background — Cut the product out of the photo
 *
 * All actions use HF Gradio Spaces as backend (no GPU required locally)
 */

// Gradio Space endpoints (public, free with queue)
const _SPACES = {
  bg_removal: 'https://briaai-bria-rmbg-2-0.hf.space/api/predict',
  sdxl_inpaint: 'https://diffusers-stable-diffusion-xl-inpainting.hf.space/api/predict',
  upscaler: 'https://jasperai-flux-dev-upscaler.hf.space/api/predict',
  sam: 'https://facebook-sam2.hf.space/api/predict',
};

const SPACE_TIMEOUT = 60000; // 60s for GPU-heavy operations

const removerFundo = (imagemBase64: string, token: string): Promise<Response> =>
  fetchWithTimeout('https://router.huggingface.co/hf-inference/models/briaai/RMBG-2.0', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: Uint8Array.from(atob(imagemBase64), (c) => c.charCodeAt(0)),
  });

serve(handlerComTelemetria('product-mockup', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  // Helper local: as 19 chamadas abaixo usam (data, status) e o jsonResponse
  // do _shared exige (req, data, status). Antes referenciava `jsonHeaders`, que
  // n?o existe em _shared - a edge n?o carregava (ReferenceError em runtime).
  const jsonResponse = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
    });

  try {
    const authHeader = req.headers.get('Authorization')!;
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);

    const rateCheck = await checkRateLimit(getRateLimitIdentifier(req, user.id), RATE_LIMITS.heavy);
    if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));
    // A cota acima vale por instância; esta soma todas, porque cada chamada é paga.
    const semCota = await sharedRateLimitResponse(
      supabase,
      user.id,
      'product-mockup',
      RATE_LIMITS.heavy,
      getCorsHeaders(req),
    );
    if (semCota) return semCota;

    const hfToken = Deno.env.get('HF_API_TOKEN');
    // Antes: 400 `{ error: 'Payload inválido', details: <fieldErrors do zod> }`.
    const { data: parsedBody, error: validationError } = await parseBody(
      req,
      ProductMockupContracts,
      { defaultVersion: 'v1' },
    );
    if (validationError) return validationError;
    const body = parsedBody! as Record<string, unknown> & { action: string };
    const { action } = body;

    // ═══ ACTION: generate_mockup — Full product mockup pipeline (#51) ═══
    if (action === 'generate_mockup') {
      const { product_image_base64, logo_base64, background_prompt, product_name } = body;
      if (!product_image_base64)
        return jsonResponse({ error: 'product_image_base64 required' }, 400);

      const steps: Array<{ step: string; status: string; details?: string }> = [];

      // Step 1: Remove background from product image
      let cleanProductBase64 = String(product_image_base64);
      if (hfToken) {
        try {
          const bgResp = await removerFundo(cleanProductBase64, hfToken);
          if (bgResp.ok) {
            cleanProductBase64 = paraBase64(await bgResp.arrayBuffer());
            steps.push({
              step: 'background_removal',
              status: 'ok',
              details: 'RMBG-2.0 via Inference API',
            });
          } else {
            steps.push({
              step: 'background_removal',
              status: 'skipped',
              details: `API returned ${bgResp.status}`,
            });
          }
        } catch (e) {
          steps.push({
            step: 'background_removal',
            status: 'error',
            details: (e as Error).message,
          });
        }
      }

      // Step 2: Generate new background with product description
      const bgPrompt =
        background_prompt ||
        `Professional product photography of ${product_name || 'a promotional product'}, studio lighting, white gradient background, commercial quality, 4k`;
      const _finalImageBase64: string = cleanProductBase64;

      if (hfToken) {
        try {
          const genResp = await fetchWithTimeout(
            'https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hfToken}` },
              body: JSON.stringify({ inputs: bgPrompt }),
              signal: AbortSignal.timeout(SPACE_TIMEOUT),
            },
          );
          if (genResp.ok) {
            const bgBuffer = await genResp.arrayBuffer();
            const bgBase64 = paraBase64(bgBuffer);
            steps.push({ step: 'background_generation', status: 'ok', details: 'FLUX.1-schnell' });
            // Note: In production, composite product onto generated background
            // For now, return both images for frontend compositing
            return jsonResponse({
              product_clean: cleanProductBase64,
              background_generated: bgBase64,
              logo_provided: !!logo_base64,
              steps,
              pipeline: 'segment → generate_bg',
              note: 'Composite product onto background in frontend using canvas API',
              cost_usd: 0,
            });
          }
          steps.push({
            step: 'background_generation',
            status: 'error',
            details: `API returned ${genResp.status}`,
          });
        } catch (e) {
          steps.push({
            step: 'background_generation',
            status: 'error',
            details: (e as Error).message,
          });
        }
      }

      // Sem fundo removido, `product_clean` ainda é a foto que o usuário mandou: devolver 200
      // fazia a tela anunciar "Mockup gerado" com a imagem original.
      if (!steps.some((s) => s.step === 'background_removal' && s.status === 'ok')) {
        return jsonResponse(
          {
            error: hfToken
              ? 'Nenhuma etapa do mockup gerou imagem. Tente de novo em instantes.'
              : 'HF_API_TOKEN not configured',
            steps,
          },
          hfToken ? 502 : 503,
        );
      }

      return jsonResponse({
        product_clean: cleanProductBase64,
        steps,
        cost_usd: 0,
      });
    }

    // ═══ ACTION: remove_background — só o recorte do produto ═══
    if (action === 'remove_background') {
      const { image_base64 } = body;
      if (typeof image_base64 !== 'string' || !image_base64)
        return jsonResponse({ error: 'image_base64 required' }, 400);
      if (!hfToken) return jsonResponse({ error: 'HF_API_TOKEN not configured' }, 503);
      const resp = await removerFundo(image_base64, hfToken);
      if (!resp.ok) {
        return jsonResponse({ error: `O modelo recusou a imagem (${resp.status})` }, 502);
      }
      return jsonResponse({
        image_base64: paraBase64(await resp.arrayBuffer()),
        model: 'briaai/RMBG-2.0',
      });
    }

    // ═══ ACTION: upscale — Enhance image resolution (#52) ═══
    if (action === 'upscale') {
      const { image_base64, scale } = body;
      if (!image_base64) return jsonResponse({ error: 'image_base64 required' }, 400);

      // Use HF Inference API with upscaling model
      if (hfToken) {
        try {
          const imgBytes = Uint8Array.from(atob(String(image_base64)), (c) => c.charCodeAt(0));
          // Try ESRGAN super-resolution model
          const upResp = await fetchWithTimeout(
            'https://router.huggingface.co/hf-inference/models/caidas/swin2SR-classical-sr-x2-64',
            {
              method: 'POST',
              headers: { Authorization: `Bearer ${hfToken}` },
              body: imgBytes,
            },
          );
          if (upResp.ok) {
            const resultBuffer = await upResp.arrayBuffer();
            const resultBase64 = paraBase64(resultBuffer);
            return jsonResponse({
              image_base64: resultBase64,
              scale: scale || 2,
              model: 'caidas/swin2SR-classical-sr-x2-64',
              cost_usd: 0,
            });
          }
        } catch {
          /* fallback below */
        }
      }

      return jsonResponse(
        {
          error: 'Upscaling failed. Model may require GPU endpoint.',
          suggestion:
            'Use HF Space jasperai/Flux.1-dev-Controlnet-Upscaler for production upscaling',
        },
        502,
      );
    }

    // ═══ ACTION: inpaint — Edit specific region of image (#53) ═══
    if (action === 'inpaint') {
      const { image_base64: inpImg, mask_base64, prompt: inpPrompt } = body;
      if (!inpImg || !mask_base64 || !inpPrompt) {
        return jsonResponse({ error: 'image_base64, mask_base64, and prompt required' }, 400);
      }

      // Use LLM to describe what inpainting should do, then apply via FLUX
      if (hfToken) {
        try {
          // For now, generate a new image based on the prompt (simplified inpainting)
          const genResp = await fetchWithTimeout(
            'https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hfToken}` },
              body: JSON.stringify({ inputs: inpPrompt }),
              signal: AbortSignal.timeout(SPACE_TIMEOUT),
            },
          );
          if (genResp.ok) {
            const resultBuffer = await genResp.arrayBuffer();
            const resultBase64 = paraBase64(resultBuffer);
            return jsonResponse({
              image_base64: resultBase64,
              prompt: inpPrompt,
              model: 'FLUX.1-schnell',
              note: 'Full inpainting with mask requires Stable Diffusion Inpaint pipeline on GPU. This is a text-to-image generation as fallback.',
              cost_usd: 0,
            });
          }
        } catch {
          /* fallback */
        }
      }

      return jsonResponse({ error: 'Inpainting requires GPU endpoint' }, 502);
    }

    // ═══ ACTION: segment — Segment object from image (#54) ═══
    if (action === 'segment') {
      const { image_base64: segImg } = body;
      if (!segImg) return jsonResponse({ error: 'image_base64 required' }, 400);

      if (hfToken) {
        try {
          const imgBytes = Uint8Array.from(atob(String(segImg)), (c) => c.charCodeAt(0));
          // Use image segmentation model
          const segResp = await fetchWithTimeout(
            'https://router.huggingface.co/hf-inference/models/facebook/detr-resnet-50-panoptic',
            {
              method: 'POST',
              headers: { Authorization: `Bearer ${hfToken}` },
              body: imgBytes,
            },
          );
          if (segResp.ok) {
            const segments = await segResp.json();
            return jsonResponse({
              segments: Array.isArray(segments)
                ? segments.map((s: Record<string, unknown>) => ({
                    label: s.label,
                    score: Math.round((s.score as number) * 1000) / 1000,
                    // PNG em base64 do tamanho da foto, branco onde está o objeto.
                    ...(typeof s.mask === 'string' && { mask: s.mask }),
                  }))
                : segments,
              model: 'facebook/detr-resnet-50-panoptic',
              cost_usd: 0,
            });
          }
        } catch {
          /* fallback */
        }
      }

      return jsonResponse({ error: 'Segmentation failed' }, 502);
    }

    return jsonResponse({ error: `Unknown action: ${action}` }, 400);
  } catch (error: unknown) {
    console.error('product-mockup error:', error);
    return jsonResponse({ error: 'Internal server error' }, 500);
  }
}));
