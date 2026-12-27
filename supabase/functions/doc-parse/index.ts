/**
 * doc-parse — Parse PDF/DOCX uploads, extract text (with OCR fallback for scanned
 * PDF pages), then delegate to rag-ingest for chunking + embedding.
 *
 * Auth: JWT (via authenticateRequest)
 * Rate limit: heavy
 *
 * Input:
 *   {
 *     ingestion_id: uuid,                    // row previously created by client
 *     collection_id: uuid,
 *     filename: string,
 *     mime: 'application/pdf' | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 *     storage_path: string,                  // path inside bucket knowledge-uploads
 *     ocr_pages?: Array<{ page: number, png_base64: string }>, // client-rasterized scanned pages
 *     force_ocr?: boolean,
 *     can_rasterize?: boolean,               // caller can send ocr_pages for mixed PDFs
 *   }
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  getCorsHeaders,
  authenticateRequest,
  exigirCota,
  RATE_LIMITS,
  parseBody,
  validateWorkspaceMembership,
  z,
} from '../_shared/mod.ts';

import { chunkText, normalizeChunkOptions } from '../_shared/chunker.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { assertAllowedUpload } from '../_shared/magic-bytes.ts';

const MAX_BYTES = 20 * 1024 * 1024;
const OCR_MIN_TEXT_PER_PAGE = 40;
const OCR_CONCURRENCY = 3;

const Input = z.object({
  ingestion_id: z.string().uuid(),
  collection_id: z.string().uuid(),
  filename: z.string().min(1).max(255),
  mime: z.enum([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ]),
  storage_path: z.string().min(3).max(500),
  ocr_pages: z
    .array(
      z.object({
        page: z.number().int().min(1),
        png_base64: z.string().min(50),
      }),
    )
    .optional(),
  force_ocr: z.boolean().optional(),
  can_rasterize: z.boolean().optional(),
  chunk_size: z.number().int().min(200).max(4000).optional(),
  chunk_overlap: z.number().int().min(0).max(3999).optional(),
  chunk_strategy: z.enum(['fixed', 'paragraph', 'sentence']).optional(),
  content_hash: z
    .string()
    .regex(/^[a-f0-9]{64}$/i, 'must be sha-256 hex')
    .optional(),
});

type IngestionStatus =
  | 'pending'
  | 'uploading'
  | 'parsing'
  | 'ocr'
  | 'chunking'
  | 'embedding'
  | 'ready'
  | 'error'
  | 'cancelled';

// O DOCX guarda o texto escapado (`&lt;script&gt;`). Decodificar depois de remover
// as tags pode RECRIAR uma tag (`&lt;scr` + `ipt&gt;`), entao sai dai um texto plano
// desescapado, sem `<` e sem `>`: o que chega ao documento e conteudo, nunca marcacao.
function textoPlano(texto: string): string {
  return decodeXmlEntities(texto).replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Tira tags em passes sucessivos: remover uma tag pode RECRIAR outra (`<scr<script>ipt>`). */
function removerTags(html: string): string {
  let atual = html;
  let anterior: string;
  do {
    anterior = atual;
    atual = atual.replace(/<[^>]+>/g, '');
  } while (atual !== anterior);
  return atual;
}

function decodeXmlEntities(texto: string): string {
  return texto
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

async function extractDocxText(bytes: Uint8Array): Promise<string> {
  const { unzip } = await import('https://esm.sh/unzipit@1.4.3');
  const { entries } = await unzip(bytes);
  const entry = entries['word/document.xml'];
  if (!entry) throw new Error('DOCX inválido: word/document.xml ausente');
  const xml = await entry.text();
  // Extract <w:t>...</w:t> and preserve paragraph breaks between <w:p>
  const paragraphs = xml
    .split(/<w:p[\s>]/i)
    .map((p) =>
      (p.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g) ?? [])
        .map((t) => textoPlano(removerTags(t)))
        .join(''),
    )
    .filter(Boolean);
  return paragraphs.join('\n').trim();
}

async function extractPdfPages(bytes: Uint8Array): Promise<string[]> {
  const { extractText, getDocumentProxy } = await import('https://esm.sh/unpdf@0.12.1');
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: false });
  return Array.isArray(text) ? text : [String(text ?? '')];
}

// `storage_path` é gravado pelo cliente e vira URL no download com service_role: só
// vale arquivo da própria ingestão. `..`, `%2e`, `\` e caracteres de controle são
// normalizados na URL e sairiam da pasta.
function caminhoDaIngestao(path: string, userId: string, ingestionId: string): boolean {
  return (
    path.startsWith(`${userId}/${ingestionId}/`) &&
    !/[\\\p{Cc}]/u.test(path) &&
    !path.split('/').some((parte) => /^(\.|%2e){1,2}$/i.test(parte))
  );
}

export type OcrPageEvent = {
  page: number;
  method: 'text' | 'ocr' | 'hybrid';
  status: 'success' | 'error';
  duration_ms: number;
  image_bytes: number;
  text_chars: number;
  error?: string;
};

async function ocrPagePng(hfToken: string, pngBase64: string): Promise<string> {
  const resp = await fetch(
    'https://router.huggingface.co/hf-inference/models/ibm-granite/granite-vision-3.3-2b',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${hfToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: {
          image: pngBase64,
          text: 'Extract ALL text from this document image. Return only the raw text, preserving line breaks.',
        },
        parameters: { max_new_tokens: 2048 },
      }),
      signal: AbortSignal.timeout(45_000),
    },
  );
  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`OCR falhou (${resp.status}): ${err.slice(0, 200)}`);
  }
  const json = await resp.json();
  return typeof json === 'string'
    ? json
    : (json?.generated_text ?? json?.[0]?.generated_text ?? '');
}

/** Approx decoded byte length of a base64 payload without allocating. */
function base64ByteLength(b64: string): number {
  const clean = b64.includes(',') ? b64.slice(b64.indexOf(',') + 1) : b64;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

async function runOcrPages(
  hfToken: string,
  pages: Array<{ page: number; png_base64: string }>,
  onProgress: (done: number, total: number) => Promise<void>,
  onPageEvent: (ev: OcrPageEvent) => void,
): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  const total = pages.length;
  let done = 0;
  for (let i = 0; i < pages.length; i += OCR_CONCURRENCY) {
    const batch = pages.slice(i, i + OCR_CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map(async (p) => {
        const start = performance.now();
        const image_bytes = base64ByteLength(p.png_base64);
        try {
          const text = await ocrPagePng(hfToken, p.png_base64);
          onPageEvent({
            page: p.page,
            method: 'ocr',
            status: 'success',
            duration_ms: Math.round(performance.now() - start),
            image_bytes,
            text_chars: text.length,
          });
          return { page: p.page, text };
        } catch (err) {
          onPageEvent({
            page: p.page,
            method: 'ocr',
            status: 'error',
            duration_ms: Math.round(performance.now() - start),
            image_bytes,
            text_chars: 0,
            error: err instanceof Error ? err.message : String(err),
          });
          throw err;
        }
      }),
    );
    for (const r of results) {
      done += 1;
      if (r.status === 'fulfilled') out.set(r.value.page, r.value.text);
    }
    await onProgress(done, total);
  }
  return out;
}

serve(
  handlerComTelemetria('doc-parse', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);
    const cors = getCorsHeaders(req);
    // Preenchido depois de conferir o dono: o catch final não deixa a ingestão presa.
    let marcarErro: ((mensagem: string) => PromiseLike<unknown>) | null = null;

    try {
      const auth = await authenticateRequest(req);
      if (auth.error) return auth.error;
      const { user } = auth;

      const recusa = await exigirCota(
        req,
        auth.supabase,
        { ...RATE_LIMITS.heavy, name: 'doc-parse' },
        user.id,
      );
      if (recusa) return recusa;

      const parsed = await parseBody(req, Input);
      if (parsed.error) return parsed.error;
      const body = parsed.data;

      const supabase = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      );

      // Ownership guard
      const { data: ingestion, error: ingErr } = await supabase
        .from('document_ingestions')
        .select('id,user_id,storage_path')
        .eq('id', body.ingestion_id)
        .maybeSingle();
      if (ingErr || !ingestion) return errorResponse(req, 'Ingestion não encontrada', 404);
      if (ingestion.user_id !== user.id) return errorResponse(req, 'Forbidden', 403);
      if (
        body.storage_path !== ingestion.storage_path ||
        !caminhoDaIngestao(body.storage_path, user.id, ingestion.id)
      ) {
        return errorResponse(req, 'Forbidden', 403);
      }
      marcarErro = (mensagem) =>
        supabase
          .from('document_ingestions')
          .update({ status: 'error', progress_pct: 0, error_message: mensagem.slice(0, 500) })
          .eq('id', ingestion.id)
          .neq('status', 'cancelled');

      // A escrita é com service_role (sem RLS): a coleção precisa ser do chamador ou
      // de um workspace dele. Coleções antigas não têm workspace, só dono.
      const { data: collection, error: colErr } = await supabase
        .from('collections')
        .select('workspace_id,user_id')
        .eq('id', body.collection_id)
        .maybeSingle();
      if (colErr) throw colErr;
      if (!collection) return errorResponse(req, 'Coleção não encontrada', 404);
      if (
        collection.user_id !== user.id &&
        !(
          collection.workspace_id &&
          (await validateWorkspaceMembership(supabase, user.id, collection.workspace_id))
        )
      ) {
        return errorResponse(req, 'Forbidden', 403);
      }
      // Sem os dois, a RLS de leitura esconde o documento e os chunks de todo mundo.
      const owner = { workspace_id: collection.workspace_id, user_id: user.id };

      // Documento sem dono (gravado por versão antiga) é invisível, e o índice único
      // (collection_id, content_hash) impede gravar outro: o reenvio adota o que existe.
      const adotarOrfao = async (d: {
        id: string;
        user_id: string | null;
        workspace_id: string | null;
      }) => {
        if (d.user_id || d.workspace_id) return;
        const chunksUpd = await supabase.from('chunks').update(owner).eq('document_id', d.id);
        if (chunksUpd.error) throw chunksUpd.error;
        const docUpd = await supabase.from('documents').update(owner).eq('id', d.id);
        if (docUpd.error) throw docUpd.error;
      };

      const updateStatus = async (
        status: IngestionStatus,
        progress: number,
        extra: Record<string, unknown> = {},
      ) => {
        await supabase
          .from('document_ingestions')
          .update({ status, progress_pct: progress, ...extra })
          .eq('id', body.ingestion_id);
      };

      // Cooperative cancellation — checked between pipeline stages.
      const CANCELLED = Symbol('ingestion_cancelled');
      const checkCancelled = async (): Promise<boolean> => {
        const { data } = await supabase
          .from('document_ingestions')
          .select('cancel_requested,status')
          .eq('id', body.ingestion_id)
          .maybeSingle();
        if (data?.cancel_requested || data?.status === 'cancelled') {
          await supabase
            .from('document_ingestions')
            .update({
              status: 'cancelled',
              error_message: 'Cancelado pelo usuário',
              progress_pct: data?.status === 'cancelled' ? undefined : 0,
            })
            .eq('id', body.ingestion_id);
          return true;
        }
        return false;
      };

      if (await checkCancelled()) return jsonResponse(req, { status: 'cancelled' });
      await updateStatus('parsing', 10);

      // Download from storage
      const dl = await supabase.storage.from('knowledge-uploads').download(body.storage_path);
      if (dl.error || !dl.data) {
        await updateStatus('error', 0, { error_message: `Download falhou: ${dl.error?.message}` });
        return errorResponse(req, 'Falha ao baixar arquivo', 500);
      }
      const bytes = new Uint8Array(await dl.data.arrayBuffer());
      if (bytes.byteLength > MAX_BYTES) {
        await updateStatus('error', 0, { error_message: 'Arquivo excede 20MB' });
        return errorResponse(req, 'Arquivo excede 20MB', 413);
      }
      // O `mime` do corpo é o que o navegador disse; a assinatura é o que o arquivo é. DOCX é um ZIP.
      try {
        const assinatura = body.mime === 'application/pdf' ? 'application/pdf' : 'application/zip';
        assertAllowedUpload(bytes, [assinatura], MAX_BYTES);
      } catch (e) {
        console.error('doc-parse: assinatura do arquivo:', e instanceof Error ? e.message : e);
        await updateStatus('error', 0, {
          error_message: 'O conteúdo do arquivo não é do tipo informado (PDF ou DOCX)',
        });
        return errorResponse(req, 'Invalid input', 415);
      }

      // O hash vem sempre dos bytes: confiar no `content_hash`/Idempotency-Key do
      // cliente ligaria a ingestão ao documento de outro arquivo.
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const effectiveHash = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

      // Persist hash on the ingestion row for observability
      await supabase
        .from('document_ingestions')
        .update({ content_hash: effectiveHash })
        .eq('id', body.ingestion_id);

      // ═══ Deduplication short-circuit ═══
      // Same file (same SHA-256) in the same notebook → reuse existing document + chunks.
      {
        const { data: existing } = await supabase
          .from('documents')
          .select('id, status, chunk_version, user_id, workspace_id')
          .eq('collection_id', body.collection_id)
          .eq('content_hash', effectiveHash)
          .eq('status', 'indexed')
          .maybeSingle();
        if (existing?.id) {
          const { count: activeChunks } = await supabase
            .from('chunks')
            .select('id', { count: 'exact', head: true })
            .eq('document_id', existing.id)
            .eq('is_active', true);
          // Only reuse when we actually have chunks — otherwise fall through and reprocess.
          if ((activeChunks ?? 0) > 0) {
            await adotarOrfao(existing);
            await supabase
              .from('document_ingestions')
              .update({
                status: 'ready',
                progress_pct: 100,
                document_id: existing.id,
                deduped_from: existing.id,
                extraction_method: 'text',
                error_message: null,
              })
              .eq('id', body.ingestion_id);
            const { error: auditErr } = await supabase
              .from('audit_events')
              .insert({
                ...owner,
                event_type: 'document.dedup_hit',
                resource_type: 'document',
                resource_id: existing.id,
                action: 'reuse',
                metadata: {
                  collection_id: body.collection_id,
                  filename: body.filename,
                  content_hash: effectiveHash,
                  reused_chunks: activeChunks ?? 0,
                  chunk_version: existing.chunk_version,
                  source: 'server_computed',
                },
              });
            // Best-effort, porém audível. supabase-js não lança: o erro vem em `{ error }`.
            if (auditErr) {
              console.warn(`[audit] falha ao registrar document.dedup_hit: ${auditErr.message}`);
            }
            return jsonResponse(req, {
              status: 'ok',
              deduped: true,
              document_id: existing.id,
              reused_chunks: activeChunks ?? 0,
              chunk_version: existing.chunk_version,
            });
          }
        }
      }

      let fullText = '';
      let extractionMethod: 'text' | 'ocr' | 'hybrid' | 'docx' = 'text';
      let pageCount: number | null = null;
      const pageEvents: OcrPageEvent[] = [];
      const parseStart = performance.now();

      if (body.mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
        fullText = await extractDocxText(bytes);
        extractionMethod = 'docx';
      } else {
        // PDF
        const pages = await extractPdfPages(bytes);
        pageCount = pages.length;
        const scannedPages = pages
          .map((t, i) => ({ page: i + 1, len: (t ?? '').trim().length }))
          .filter((p) => p.len < OCR_MIN_TEXT_PER_PAGE);

        const hfToken = Deno.env.get('HF_API_TOKEN');
        const tudoEscaneado = body.force_ocr || scannedPages.length === pages.length;
        // PDF misto: só pede as páginas a quem sabe rasterizar. Sem OCR disponível ou
        // sem quem rasterize (reprocessamento), segue com o texto nativo.
        const misto =
          !tudoEscaneado &&
          scannedPages.length > 0 &&
          !!hfToken &&
          (body.can_rasterize === true || !!body.ocr_pages?.length);

        if (tudoEscaneado || misto) {
          // Scanned pages OR forced → require client-provided PNGs
          if (!hfToken) {
            await updateStatus('error', 0, { error_message: 'HF_API_TOKEN ausente' });
            return errorResponse(req, 'OCR indisponível: HF_API_TOKEN não configurado', 503);
          }
          if (!body.ocr_pages?.length) {
            await updateStatus('error', 0, {
              error_message:
                'PDF escaneado detectado. Cliente precisa rasterizar páginas antes do reenvio.',
            });
            return jsonResponse(
              req,
              {
                error: 'ocr_pages_required',
                message: 'PDF escaneado. Envie ocr_pages: [{page,png_base64}]',
                scanned_page_count: scannedPages.length,
                scanned_pages: body.force_ocr
                  ? pages.map((_, i) => i + 1)
                  : scannedPages.map((p) => p.page),
                partial: misto,
                total_pages: pages.length,
              },
              422,
            );
          }
          // OCR é chamada paga, uma por página.
          const { data: budget } = await supabase.rpc('check_budget', {
            p_workspace_id: collection.workspace_id ?? auth.workspaceId,
          });
          if (budget?.configured && !budget.allowed) {
            await updateStatus('error', 0, {
              error_message: 'Orçamento de IA do workspace esgotado: o OCR não foi feito.',
            });
            return jsonResponse(
              req,
              { error: 'Orçamento do workspace esgotado', reason: budget.reason },
              402,
            );
          }
          if (await checkCancelled()) return jsonResponse(req, { status: 'cancelled' });
          await updateStatus('ocr', 30);
          let ocrMap: Map<number, string>;
          try {
            ocrMap = await runOcrPages(
              hfToken,
              body.ocr_pages,
              async (done, total) => {
                const pct = 30 + Math.floor((done / total) * 40);
                await updateStatus('ocr', pct);
                if (await checkCancelled()) throw CANCELLED;
              },
              (ev) => pageEvents.push(ev),
            );
          } catch (e) {
            if (e === CANCELLED) return jsonResponse(req, { status: 'cancelled' });
            throw e;
          } finally {
            // O modelo não devolve tokens nem preço: fica a contagem de páginas pagas. Custo 0 e não
            // nulo porque o gatilho `update_budget_on_usage` soma o valor direto.
            const { error: usageErr } = await supabase.from('usage_records').insert({
              workspace_id: collection.workspace_id ?? auth.workspaceId,
              user_id: user.id,
              record_type: 'llm_call',
              tokens: null,
              cost_usd: 0,
              metadata: {
                model: 'ibm-granite/granite-vision-3.3-2b',
                provider: 'huggingface',
                caller: 'doc-parse',
                ocr_pages: pageEvents.filter((ev) => ev.method === 'ocr').length,
                cost_unknown: true,
              },
            });
            if (usageErr) console.error('[doc-parse] consumo não registrado:', usageErr.message);
          }

          const combined = pages.map((t, i) => {
            const p = i + 1;
            const ocr = ocrMap.get(p);
            return ocr && ocr.length > (t?.length ?? 0) ? ocr : (t ?? '');
          });
          fullText = combined.map((t, i) => `\n\n--- Página ${i + 1} ---\n${t}`).join('');
          extractionMethod =
            scannedPages.length === pages.length ? 'ocr' : ocrMap.size > 0 ? 'hybrid' : 'text';
        } else {
          // Pure text extraction — emit one event per page for parity with OCR path
          const textStart = performance.now();
          const perPage =
            pages.length > 0 ? Math.round((performance.now() - textStart) / pages.length) : 0;
          pages.forEach((t, i) => {
            pageEvents.push({
              page: i + 1,
              method: 'text',
              status: (t ?? '').trim().length > 0 ? 'success' : 'error',
              duration_ms: perPage,
              image_bytes: 0,
              text_chars: (t ?? '').length,
              ...((t ?? '').trim().length === 0 ? { error: 'empty_page' } : {}),
            });
          });
          fullText = pages.map((t, i) => `\n\n--- Página ${i + 1} ---\n${t ?? ''}`).join('');
          extractionMethod = 'text';
        }
      }

      // Emit detailed per-page OCR/extraction audit events (best-effort, non-blocking failure)
      if (pageEvents.length > 0) {
        const totalDuration = Math.round(performance.now() - parseStart);
        const auditRows = pageEvents.map((ev) => ({
          ...owner,
          event_type: 'ocr.page',
          resource_type: 'document_ingestion',
          resource_id: body.ingestion_id,
          action: ev.status === 'success' ? 'extract' : 'extract_failed',
          metadata: {
            page: ev.page,
            method: ev.method,
            status: ev.status,
            duration_ms: ev.duration_ms,
            image_bytes: ev.image_bytes,
            text_chars: ev.text_chars,
            filename: body.filename,
            mime: body.mime,
            collection_id: body.collection_id,
            extraction_method: extractionMethod,
            total_parse_ms: totalDuration,
            ...(ev.error ? { error: ev.error.slice(0, 500) } : {}),
          },
        }));
        const { error: auditErr } = await supabase.from('audit_events').insert(auditRows);
        if (auditErr) {
          console.error('[doc-parse] audit_events insert failed:', auditErr.message);
        }
      }

      fullText = fullText.trim();
      if (!fullText || fullText.length < 20) {
        await updateStatus('error', 0, { error_message: 'Nenhum texto extraído' });
        return errorResponse(req, 'Nenhum texto foi extraído do documento', 422);
      }

      // Cria row em documents
      const chunkOpts = normalizeChunkOptions({
        size: body.chunk_size,
        overlap: body.chunk_overlap,
        strategy: body.chunk_strategy,
      });

      if (await checkCancelled()) return jsonResponse(req, { status: 'cancelled' });
      await updateStatus('chunking', 75, { pages: pageCount, extraction_method: extractionMethod });

      const { data: doc, error: docErr } = await supabase
        .from('documents')
        .insert({
          ...owner,
          collection_id: body.collection_id,
          title: body.filename,
          source_type: 'upload',
          source_url: body.storage_path,
          mime_type: body.mime,
          size_bytes: bytes.byteLength,
          status: 'processing',
          content_hash: effectiveHash || null,
          chunk_size: chunkOpts.size,
          chunk_overlap: chunkOpts.overlap,
          chunk_strategy: chunkOpts.strategy,
          chunk_version: 1,
          parsed_text: fullText,

          metadata: {
            filename: body.filename,
            extraction_method: extractionMethod,
            pages: pageCount,
            ingestion_id: body.ingestion_id,
          },
        })
        .select('id')
        .single();
      if (docErr || !doc) {
        await updateStatus('error', 0, { error_message: `documents insert: ${docErr?.message}` });
        return errorResponse(req, 'Falha ao criar documento', 500);
      }

      await supabase
        .from('document_ingestions')
        .update({ document_id: doc.id })
        .eq('id', body.ingestion_id);

      if (await checkCancelled()) return jsonResponse(req, { status: 'cancelled' });
      await updateStatus('embedding', 85);

      const chunks = chunkText(fullText, chunkOpts);

      // Fetch notebook name for chunk metadata (best-effort)
      let notebookName: string | null = null;
      try {
        const { data: col } = await supabase
          .from('collections')
          .select('name')
          .eq('id', body.collection_id)
          .maybeSingle();
        notebookName = (col?.name as string | undefined) ?? null;
      } catch {
        /* skip */
      }

      const chunkRows = chunks.map((content, i) => ({
        ...owner,
        document_id: doc.id,
        content,
        chunk_index: i,
        embedding_status: 'pending',
        token_count: Math.ceil(content.length / 4),
        chunk_version: 1,
        is_active: true,
        metadata: {
          filename: body.filename,
          extraction_method: extractionMethod,
          collection_id: body.collection_id,
          notebook_name: notebookName,
          chunk_strategy: chunkOpts.strategy,
          chunk_size: chunkOpts.size,
          chunk_overlap: chunkOpts.overlap,
        },
      }));
      const { error: cErr } = await supabase.from('chunks').insert(chunkRows);
      if (cErr) {
        await updateStatus('error', 0, { error_message: `chunks insert: ${cErr.message}` });
        return errorResponse(req, 'Falha ao gravar chunks', 500);
      }

      await supabase.from('documents').update({ status: 'indexed' }).eq('id', doc.id);
      await updateStatus('ready', 100, { error_message: null });

      // Dispara embeddings em background via rag-embed-backfill (best-effort)
      supabase.functions
        .invoke('rag-embed-backfill', {
          body: { document_id: doc.id },
        })
        .then(({ error }) => {
          if (error) console.warn(`[doc-parse] backfill de ${doc.id} falhou: ${error.message}`);
        })
        .catch((e) => console.warn(`[doc-parse] backfill de ${doc.id} falhou: ${e?.message ?? e}`));

      return jsonResponse(req, {
        status: 'ok',
        document_id: doc.id,
        chunks: chunks.length,
        pages: pageCount,
        extraction_method: extractionMethod,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error('[doc-parse] falhou:', msg);
      try {
        await marcarErro?.(`Falha ao extrair o documento: ${msg}`);
      } catch (erroMarcar) {
        console.error('[doc-parse] ingestão não foi marcada como erro:', erroMarcar);
      }
      return new Response(JSON.stringify({ error: 'Falha ao extrair o documento' }), {
        status: 500,
        headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }
  }),
);
