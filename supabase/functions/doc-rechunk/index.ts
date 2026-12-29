/**
 * doc-rechunk — Re-chunk and re-embed an existing document with new settings,
 * preserving historical chunks so past citations stay resolvable.
 *
 * Auth: JWT (via authenticateRequest). service_role + ownership check: workspace da
 *       knowledge_base, da coleção ou do documento → workspace_members.
 *
 * Behavior:
 *   1. Reads current documents row (must have parsed_text, or storage_path to re-parse fallback).
 *   2. Generates chunks with the requested strategy/size/overlap and inserts them inactive.
 *   3. Activates the new version, then marks the old chunks is_active = false (kept for history).
 *   4. Bumps documents.chunk_version; any failure restores the previous version.
 *   5. Fires rag-embed-backfill in the background.
 *
 * Input:
 *   {
 *     document_id: uuid,
 *     chunk_size?: number (200-4000, default keeps existing),
 *     chunk_overlap?: number (>=0 and < chunk_size, default keeps existing),
 *     chunk_strategy?: 'fixed'|'paragraph'|'sentence' (default keeps existing),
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
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  parseBody,
  z,
} from '../_shared/mod.ts';
import { chunkText, normalizeChunkOptions } from '../_shared/chunker.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

const Input = z.object({
  document_id: z.string().uuid(),
  chunk_size: z.number().int().min(200).max(4000).optional(),
  chunk_overlap: z.number().int().min(0).max(3999).optional(),
  chunk_strategy: z.enum(['fixed', 'paragraph', 'sentence']).optional(),
});

serve(handlerComTelemetria('doc-rechunk', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  const cors = getCorsHeaders(req);

  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;
    const { user } = auth;

    const rate = checkRateLimit(getRateLimitIdentifier(req, user.id), RATE_LIMITS.heavy);
    if (!rate.allowed) return createRateLimitResponse(rate, getCorsHeaders(req));

    const parsed = await parseBody(req, Input);
    if (parsed.error) return parsed.error;
    const body = parsed.data;

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    // Ownership check via workspace membership
    const { data: doc, error: docErr } = await supabase
      .from('documents')
      .select(
        `
        id, title, chunk_size, chunk_overlap, chunk_strategy, chunk_version,
        parsed_text, source_url, mime_type, collection_id, metadata, workspace_id, user_id,
        collections (
          id, name, workspace_id, knowledge_base_id,
          knowledge_bases ( workspace_id )
        )
      `,
      )
      .eq('id', body.document_id)
      .maybeSingle();

    if (docErr || !doc) return errorResponse(req, 'Documento não encontrado', 404);

    // Verify user has access to the workspace. Coleção sem knowledge_base é válida.
    const collection = (
      doc as {
        collections?: {
          name?: string | null;
          workspace_id?: string | null;
          knowledge_base_id?: string | null;
          knowledge_bases?: { workspace_id?: string | null } | null;
        } | null;
      }
    ).collections;
    const wsId =
      collection?.knowledge_bases?.workspace_id ?? collection?.workspace_id ?? doc.workspace_id;
    if (!wsId) return errorResponse(req, 'Documento sem workspace', 403);

    const { data: membership } = await supabase
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', wsId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (!membership) return errorResponse(req, 'Sem permissão para este documento', 403);

    if (!doc.parsed_text || doc.parsed_text.length < 20) {
      return errorResponse(
        req,
        'Documento sem texto parseado salvo. Reenvie o arquivo para poder re-chunkar.',
        409,
      );
    }

    const nextOpts = normalizeChunkOptions({
      size: body.chunk_size ?? doc.chunk_size,
      overlap: body.chunk_overlap ?? doc.chunk_overlap,
      strategy: (body.chunk_strategy ?? doc.chunk_strategy) as 'fixed' | 'paragraph' | 'sentence',
    });

    // If nothing actually changes, short-circuit
    if (
      nextOpts.size === doc.chunk_size &&
      nextOpts.overlap === doc.chunk_overlap &&
      nextOpts.strategy === doc.chunk_strategy
    ) {
      return jsonResponse(req, {
        status: 'noop',
        message: 'Configurações idênticas às atuais — nada a fazer',
        chunk_version: doc.chunk_version,
      });
    }

    const nextVersion = (doc.chunk_version ?? 1) + 1;

    // Antes de mexer em qualquer chunk: zero blocos não pode deixar o documento vazio.
    const newChunks = chunkText(doc.parsed_text, nextOpts);
    if (newChunks.length === 0) {
      return errorResponse(req, 'Rechunk gerou zero blocos — cheque estratégia/tamanho', 422);
    }

    const notebookName = collection?.name ?? null;
    const meta = (doc.metadata ?? {}) as Record<string, unknown>;

    const rows = newChunks.map((content, i) => ({
      document_id: doc.id,
      workspace_id: wsId,
      user_id: doc.user_id ?? user.id,
      knowledge_base_id: collection?.knowledge_base_id ?? null,
      content,
      chunk_index: i,
      embedding_status: 'pending',
      token_count: Math.ceil(content.length / 4),
      chunk_version: nextVersion,
      is_active: false,
      metadata: {
        filename: meta.filename ?? doc.title,
        extraction_method: meta.extraction_method ?? null,
        collection_id: doc.collection_id,
        notebook_name: notebookName,
        chunk_strategy: nextOpts.strategy,
        chunk_size: nextOpts.size,
        chunk_overlap: nextOpts.overlap,
        rechunked_at: new Date().toISOString(),
      },
    }));

    // Sem transação no PostgREST: os novos entram inativos, são ativados e só então os
    // antigos saem. Falha no meio desfaz — o documento nunca fica sem chunk ativo.
    const { error: insErr } = await supabase.from('chunks').insert(rows);
    if (insErr) {
      console.error('doc-rechunk insert error:', insErr);
      return errorResponse(req, 'Falha ao inserir novos chunks', 500);
    }

    const { data: previous, error: prevErr } = await supabase
      .from('chunks')
      .select('chunk_version')
      .eq('document_id', doc.id)
      .eq('is_active', true);
    const previousVersions = [
      ...new Set((previous ?? []).map((c: { chunk_version: number }) => c.chunk_version)),
    ];

    const rollback = async (step: string, cause: unknown) => {
      console.error(`doc-rechunk ${step} error:`, cause);
      // Reativa os antigos antes de apagar os novos.
      if (previousVersions.length > 0) {
        const { error } = await supabase
          .from('chunks')
          .update({ is_active: true })
          .eq('document_id', doc.id)
          .in('chunk_version', previousVersions);
        if (error) {
          console.error('doc-rechunk rollback error:', error);
          return errorResponse(req, 'Falha ao trocar a versão dos chunks', 500);
        }
      }
      const { error } = await supabase
        .from('chunks')
        .delete()
        .eq('document_id', doc.id)
        .eq('chunk_version', nextVersion);
      if (error) console.error('doc-rechunk rollback error:', error);
      return errorResponse(req, 'Falha ao trocar a versão dos chunks', 500);
    };

    if (prevErr) return await rollback('read', prevErr);

    const { error: activateErr } = await supabase
      .from('chunks')
      .update({ is_active: true })
      .eq('document_id', doc.id)
      .eq('chunk_version', nextVersion);
    if (activateErr) return await rollback('activate', activateErr);

    // Archive previous chunks (keep rows for historical citations)
    const { error: archiveErr } = await supabase
      .from('chunks')
      .update({ is_active: false })
      .eq('document_id', doc.id)
      .eq('is_active', true)
      .neq('chunk_version', nextVersion);
    if (archiveErr) return await rollback('archive', archiveErr);

    const { error: docUpdErr } = await supabase
      .from('documents')
      .update({
        chunk_size: nextOpts.size,
        chunk_overlap: nextOpts.overlap,
        chunk_strategy: nextOpts.strategy,
        chunk_version: nextVersion,
        // Os chunks já estão ativos. Ninguém fecha o status depois (o backfill só
        // grava o vetor), então 'processing' ficava para sempre. Igual ao doc-parse.
        status: 'indexed',
      })
      .eq('id', doc.id);
    if (docUpdErr) return await rollback('document', docUpdErr);

    // Audit event (best-effort)
    const { error: auditErr } = await supabase
      .from('audit_events')
      .insert({
        user_id: user.id,
        workspace_id: wsId,
        event_type: 'document.rechunk',
        resource_type: 'document',
        resource_id: doc.id,
        action: 'rechunk',
        metadata: {
          from: {
            size: doc.chunk_size,
            overlap: doc.chunk_overlap,
            strategy: doc.chunk_strategy,
            version: doc.chunk_version,
          },
          to: { ...nextOpts, version: nextVersion },
          chunks_created: rows.length,
        },
      });
    // Auditoria é best-effort para não derrubar o rechunk, mas a falha precisa deixar
    // rastro. supabase-js não lança: o erro vem em `{ error }`.
    if (auditErr) {
      console.warn(`[audit] falha ao registrar document.rechunk: ${auditErr.message}`);
    }

    // Fire embeddings in background
    supabase.functions
      .invoke('rag-embed-backfill', {
        body: { document_id: doc.id },
      })
      .catch(() => {});

    return jsonResponse(req, {
      status: 'ok',
      document_id: doc.id,
      chunk_version: nextVersion,
      chunks_created: rows.length,
      settings: nextOpts,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('[doc-rechunk] falhou:', msg);
    return new Response(JSON.stringify({ error: 'Falha ao rechunkar o documento' }), {
      status: 500,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
}));
