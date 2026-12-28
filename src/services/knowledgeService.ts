/**
 * Nexus Agents Studio — Knowledge Service
 * Collections, documents, chunks management for Super Cérebro.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { supabase } from '@/integrations/supabase/client';
import { invokeTracedFunction } from '@/services/llmGatewayService';
import { resolveWorkspaceIdAtual } from '@/hooks/useCurrentWorkspace';
import { logger } from '@/lib/logger';
import { carimboDoInquilino } from '@/lib/inquilino';
import { carimboDoPai } from '@/lib/carimboDoPai';

/** Tamanho de página das listagens do Super Cérebro (etapa 249). */
const PAGE_DEFAULT = 50;

/**
 * Teto de documentos varridos para montar o `in(document_id, ...)` do rerank.
 * Acima disso a URL do PostgREST estoura (414).
 */
const DOC_SCAN_CAP = 200;

export async function listCollections(limit = PAGE_DEFAULT, offset = 0) {
  const { data, error, count } = await supabaseExternal
    .from('collections')
    .select('*, documents:documents(count)', { count: 'exact' })
    .order('updated_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;
  return { data: data ?? [], total: count ?? (data ?? []).length };
}

export async function createCollection(name: string, description?: string) {
  const { data, error } = await supabaseExternal
    .from('collections')
    .insert({ ...(await carimboDoInquilino()), name, description })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteCollection(id: string) {
  // Os documentos saem em cascata, mas `chunks` não tem FK para eles: sem apagar aqui,
  // sobram trechos órfãos contados nos KPIs. Lê os ids antes, apaga só depois.
  const docIds: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseExternal
      .from('documents')
      .select('id')
      .eq('collection_id', id)
      .order('id')
      .range(from, from + 999);
    if (error) throw error;
    docIds.push(...(data ?? []).map((d) => d.id));
    if ((data ?? []).length < 1000) break;
  }

  const { data: apagadas, error } = await supabaseExternal
    .from('collections')
    .delete()
    .eq('id', id)
    .select('id');
  if (error) throw error;
  // A RLS filtra a linha sem devolver erro: zero linhas = nada foi apagado.
  if (!apagadas?.length) throw new Error('Você não tem permissão para excluir esta coleção');

  await apagarChunksDe(docIds);
}

/** Trechos de documentos já apagados; em blocos para o `in(...)` caber na URL. */
async function apagarChunksDe(docIds: string[]) {
  for (let i = 0; i < docIds.length; i += 100) {
    const { error } = await supabaseExternal
      .from('chunks')
      .delete()
      .in('document_id', docIds.slice(i, i + 100));
    if (error) throw error;
  }
}

export async function listDocuments(collectionId: string, limit = PAGE_DEFAULT, offset = 0) {
  const { data, error, count } = await supabaseExternal
    .from('documents')
    .select('*', { count: 'exact' })
    .eq('collection_id', collectionId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;
  return { data: data ?? [], total: count ?? (data ?? []).length };
}

export async function searchKnowledge(
  query: string,
  options?: {
    collectionIds?: string[];
    topK?: number;
    threshold?: number;
  },
) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');

  const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/cerebro-query`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({
      query,
      collection_ids: options?.collectionIds,
      top_k: options?.topK || 10,
      threshold: options?.threshold || 0.7,
    }),
  });

  if (!resp.ok) throw new Error('Knowledge search failed');
  return resp.json();
}

export async function getCollectionStats(collectionId: string) {
  // Count documents in this collection
  const docsResult = await supabaseExternal
    .from('documents')
    .select('id', { count: 'exact', head: false })
    .eq('collection_id', collectionId);
  if (docsResult.error) throw docsResult.error;

  const docIds = (docsResult.data ?? []).map((d: DbRow) => d.id);

  // Count chunks belonging to those documents (not to collectionId directly)
  let chunksCount = 0;
  if (docIds.length > 0) {
    const chunksResult = await supabaseExternal
      .from('chunks')
      .select('*', { count: 'exact', head: true })
      .in('document_id', docIds);
    if (chunksResult.error) throw chunksResult.error;
    chunksCount = chunksResult.count || 0;
  }

  return {
    documents: docsResult.count || 0,
    chunks: chunksCount,
  };
}

export async function listKnowledgeBases(limit = PAGE_DEFAULT, offset = 0) {
  const { data, error, count } = await supabaseExternal
    .from('knowledge_bases')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  return { data: data ?? [], total: count ?? (data ?? []).length };
}

export async function deleteKnowledgeBase(id: string) {
  const { error } = await supabaseExternal.from('knowledge_bases').delete().eq('id', id);
  if (error) throw error;
}

export async function listVectorIndexes(limit = PAGE_DEFAULT, offset = 0) {
  const { data, error, count } = await supabaseExternal
    .from('vector_indexes')
    .select('*, knowledge_bases(name)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  return { data: data ?? [], total: count ?? (data ?? []).length };
}

export async function getChunkEmbeddingStats() {
  const [done, pending, failed] = await Promise.all([
    supabaseExternal
      .from('chunks')
      .select('id', { count: 'exact', head: true })
      .eq('embedding_status', 'done'),
    supabaseExternal
      .from('chunks')
      .select('id', { count: 'exact', head: true })
      .eq('embedding_status', 'pending'),
    supabaseExternal
      .from('chunks')
      .select('id', { count: 'exact', head: true })
      .eq('embedding_status', 'failed'),
  ]);
  // Contagem que falhou não é zero: quem mostra o número precisa saber que não mediu.
  const falha = done.error ?? pending.error ?? failed.error;
  if (falha) throw falha;
  return { done: done.count ?? 0, pending: pending.count ?? 0, failed: failed.count ?? 0 };
}

/** Arquivos em cada etapa da ingestão agora (`document_ingestions.status`). */
export async function contarIngestoesPorEtapa() {
  const contar = async (status: string[]) => {
    const { count, error } = await supabaseExternal
      .from('document_ingestions')
      .select('id', { count: 'exact', head: true })
      .in('status', status);
    if (error) throw error;
    return count ?? 0;
  };
  const [parsing, chunking, embeddings, prontos] = await Promise.all([
    contar(['pending', 'uploading', 'parsing', 'ocr']),
    contar(['chunking']),
    contar(['embedding']),
    contar(['ready']),
  ]);
  return { parsing, chunking, embeddings, prontos };
}

export type {
  RerankResult,
  RerankResponse,
  DocOcrAction,
  DocOcrOptions,
  DocOcrResult,
} from './types/knowledgeTypes';
import type { RerankResponse, DocOcrOptions, DocOcrResult } from './types/knowledgeTypes';
import type { DbRow } from '@/types/dbRow';
import { loadIngestionConfig } from '@/lib/ingestionConfig';

/**
 * Rerank chunks using the rag-rerank edge function.
 * Supports Cohere, HuggingFace BGE, and LLM fallback layers.
 */
export async function rerankChunks(
  query: string,
  chunks: Record<string, unknown>[],
  options?: { topK?: number; knowledgeBaseId?: string },
): Promise<RerankResponse> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');

  const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/rag-rerank`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({
      query,
      chunks,
      top_k: options?.topK || 5,
      knowledge_base_id: options?.knowledgeBaseId,
    }),
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error((err as Record<string, string>).error || `Rerank failed (${resp.status})`);
  }

  return resp.json();
}

/** Fetch chunks, optionally filtered by knowledge base */
export async function fetchChunksForRerank(kbId?: string, limit = 50) {
  let query = supabaseExternal
    .from('chunks')
    .select('id, content, chunk_index, token_count, document_id, metadata')
    .limit(limit)
    .order('created_at', { ascending: false });

  if (kbId) {
    // `.in('document_id', docIds)` vai na URL: com muitos documentos a
    // requisição estoura o limite do servidor (414), não "vem pouca coisa".
    // O teto mantém a requisição válida e é sinalizado, porque o rerank com
    // parte dos documentos é pior que saber que houve corte.
    const {
      data: docs,
      error: docsErr,
      count: docsCount,
    } = await supabaseExternal
      .from('documents')
      .select('id, collection_id, collections!inner(knowledge_base_id)', { count: 'exact' })
      .eq('collections.knowledge_base_id', kbId)
      .order('id', { ascending: true })
      .range(0, DOC_SCAN_CAP - 1);
    if (docsErr) throw docsErr;
    const docIds = (docs || []).map((d: DbRow) => d.id);
    if (docIds.length === 0) return [];
    if ((docsCount ?? docIds.length) > docIds.length) {
      logger.warn('rerank: base maior que o teto de documentos varridos', {
        kbId,
        documentos: docsCount,
        varridos: docIds.length,
      });
    }
    query = query.in('document_id', docIds);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export async function createKnowledgeBaseWithWorkspace(kb: {
  name: string;
  description?: string;
  embedding_model?: string;
  metadata?: Record<string, string>;
}) {
  // Etapa 101 do `docs/qa/04-PLANO.md` (RBAC-04): esta consulta não tinha
  // `.eq('user_id', ...)`, e o workspace arbitrário era GRAVADO como dono da base
  // de conhecimento. Agora vem do resolvedor canônico.
  const workspaceId = await resolveWorkspaceIdAtual();
  if (!workspaceId) throw new Error('Workspace não identificado');
  const { data, error } = await supabaseExternal
    .from('knowledge_bases')
    .insert({
      ...kb,
      ...(await carimboDoInquilino(workspaceId)),
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateKnowledgeBase(
  id: string,
  updates: { name?: string; description?: string; embedding_model?: string },
) {
  const { error } = await supabaseExternal.from('knowledge_bases').update(updates).eq('id', id);
  if (error) throw error;
}

export async function createCollectionInKB(kb_id: string, name: string) {
  const { error } = await supabaseExternal.from('collections').insert({
    ...(await carimboDoPai('knowledge_bases', kb_id)),
    name,
    knowledge_base_id: kb_id,
  });
  if (error) throw error;
}

export async function createDocument(doc: {
  title: string;
  collection_id: string;
  source_type?: string;
  source_url?: string | null;
  mime_type?: string;
  status?: string;
}) {
  const { data, error } = await supabaseExternal
    .from('documents')
    .insert({ ...(await carimboDoPai('collections', doc.collection_id)), ...doc })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function invokeRagIngest(body: Record<string, unknown>) {
  return invokeTracedFunction('rag-ingest', body, { spanKind: 'rag' });
}

export async function getDocumentCount(collectionId: string) {
  const { count, error } = await supabaseExternal
    .from('documents')
    .select('id', { count: 'exact', head: true })
    .eq('collection_id', collectionId);
  if (error) throw error;
  return count ?? 0;
}

export async function getChunkCountForCollection(documentIds: string[]) {
  const { count, error } = await supabaseExternal
    .from('chunks')
    .select('id', { count: 'exact', head: true })
    .in('document_id', documentIds);
  if (error) throw error;
  return count ?? 0;
}

export async function getKBHealthStats() {
  const [docs, chunks, colls] = await Promise.all([
    supabaseExternal.from('documents').select('*', { count: 'exact', head: true }),
    supabaseExternal.from('chunks').select('*', { count: 'exact', head: true }),
    supabaseExternal.from('collections').select('*', { count: 'exact', head: true }),
  ]);
  const falha = docs.error ?? chunks.error ?? colls.error;
  if (falha) throw falha;
  return {
    docCount: docs.count ?? 0,
    chunkCount: chunks.count ?? 0,
    collCount: colls.count ?? 0,
  };
}

export async function createPromptVersion(pv: {
  agent_id: string;
  content: string;
  user_id: string;
  change_summary?: string;
}) {
  const { error } = await supabaseExternal
    .from('prompt_versions')
    .insert({ ...pv, ...(await carimboDoPai('agents', pv.agent_id)) });
  if (error) throw error;
}

export async function listPromptVersions(agentId: string, limit = PAGE_DEFAULT, offset = 0) {
  const { data, error, count } = await supabaseExternal
    .from('prompt_versions')
    .select('id, version, change_summary, is_active', { count: 'exact' })
    .eq('agent_id', agentId)
    .order('version', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  return { data: data ?? [], total: count ?? (data ?? []).length };
}

export async function listCollectionsForKB(kbId: string, limit = PAGE_DEFAULT, offset = 0) {
  const { data, error, count } = await supabaseExternal
    .from('collections')
    .select('*', { count: 'exact' })
    .eq('knowledge_base_id', kbId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  return { data: data ?? [], total: count ?? (data ?? []).length };
}

export async function listChunksForDocuments(docIds: string[], limit = 100) {
  if (docIds.length === 0) return [];
  const { data, error } = await supabaseExternal
    .from('chunks')
    .select('*')
    .in('document_id', docIds)
    .order('chunk_index', { ascending: true })
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}

export async function createCollectionForKB(kbId: string, name: string, description?: string) {
  const { error } = await supabaseExternal.from('collections').insert({
    ...(await carimboDoPai('knowledge_bases', kbId)),
    name,
    description,
    knowledge_base_id: kbId,
  });
  if (error) throw error;
}

export async function deleteDocument(docId: string) {
  // O documento primeiro: se a RLS não deixar, os trechos dele continuam no lugar.
  const { data, error } = await supabaseExternal
    .from('documents')
    .delete()
    .eq('id', docId)
    .select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Você não tem permissão para excluir este documento');
  await apagarChunksDe([docId]);
}

export async function createDocumentWithIngest(
  doc: { title: string; collection_id: string; source_url?: string | null; source_type?: string },
  content?: string,
) {
  const { data, error } = await supabaseExternal
    .from('documents')
    .insert({
      ...(await carimboDoPai('collections', doc.collection_id)),
      title: doc.title,
      collection_id: doc.collection_id,
      source_url: doc.source_url || null,
      source_type: doc.source_type || 'manual',
      status: 'pending',
    })
    .select('id')
    .single();
  if (error || !data) throw error || new Error('Failed to create document');

  let ingestResult = null;
  if (content?.trim()) {
    const ing = loadIngestionConfig();
    ingestResult = await invokeTracedFunction(
      'rag-ingest',
      {
        document_id: data.id,
        content: content.trim(),
        chunk_size: ing.chunkSize,
        chunk_overlap: ing.chunkOverlap,
      },
      { spanKind: 'rag' },
    );
  }
  return { docId: data.id, ingestResult };
}

export async function updateKBCounts(kbId: string, docCount: number, chunkCount: number) {
  const { error } = await supabaseExternal
    .from('knowledge_bases')
    .update({ document_count: docCount, chunk_count: chunkCount })
    .eq('id', kbId);
  if (error) throw error;
}

// ─────────────────────────────────────────────
// Document OCR (doc-ocr Edge Function)
// ─────────────────────────────────────────────

/**
 * Invokes the doc-ocr Edge Function (IBM Granite Vision 3.3-2b).
 * Routes between full-text OCR, descriptive analysis, table extraction
 * and structured field extraction.
 */
export async function runDocOcr(opts: DocOcrOptions): Promise<DocOcrResult> {
  if (!opts.imageBase64 && !opts.imageUrl) {
    throw new Error('Forneça imageBase64 ou imageUrl');
  }
  return invokeTracedFunction<DocOcrResult>(
    'doc-ocr',
    {
      action: opts.action ?? 'ocr',
      image_base64: opts.imageBase64,
      image_url: opts.imageUrl,
      prompt: opts.prompt,
      fields: opts.fields,
    },
    {
      spanKind: 'tool',
      extractModel: () => 'ibm-granite-vision-3.3-2b',
    },
  );
}

/**
 * Versao efetiva do pipeline RAG.
 *
 * O banco nao guarda "versoes do pipeline" como entidade: a versao efetiva e
 * a combinacao provider/model/dimensoes de cada indice vetorial. O snapshot vem
 * de `vector_indexes` agrupado por essa assinatura, na ordem do indice mais
 * recente de cada combinacao.
 */
export type RagIndexVersion = {
  key: string;
  provider: string;
  model: string;
  dimensions: number;
  status: string;
  indexes: number;
  knowledgeBases: string[];
  createdAt: string;
};

export async function getRagIndexVersions(): Promise<RagIndexVersion[]> {
  const { data, error } = await supabaseExternal
    .from('vector_indexes')
    .select('id, provider, model, dimensions, status, created_at, knowledge_bases(name)')
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw error;

  const map = new Map<string, RagIndexVersion>();
  for (const row of (data ?? []) as DbRow[]) {
    const provider = (row.provider as string) || 'pgvector';
    const model = (row.model as string) || 'text-embedding-3-large';
    const dimensions = (row.dimensions as number) || 0;
    const key = provider + ':' + model + ':' + dimensions;
    const kbName = (row.knowledge_bases as { name?: string } | null)?.name;

    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        key,
        provider,
        model,
        dimensions,
        status: (row.status as string) || 'active',
        indexes: 1,
        knowledgeBases: kbName ? [kbName] : [],
        createdAt: (row.created_at as string) ?? '',
      });
      continue;
    }
    existing.indexes += 1;
    if (kbName && !existing.knowledgeBases.includes(kbName)) {
      existing.knowledgeBases.push(kbName);
    }
    if (row.status === 'active') existing.status = 'active';
  }
  return Array.from(map.values());
}

/** Ingestoes por dia (ultimos N dias), separando concluidas e com erro. */
export type IngestionThroughputPoint = {
  day: string;
  ready: number;
  error: number;
  total: number;
};

/** `AAAA-MM-DD` no fuso de quem olha: o balde e a linha precisam da mesma referência. */
function diaLocal(d: Date): string {
  const dois = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}

export async function getIngestionThroughput(days = 14): Promise<IngestionThroughputPoint[]> {
  const since = new Date();
  since.setDate(since.getDate() - (days - 1));
  since.setHours(0, 0, 0, 0);

  const { data, error } = await supabaseExternal
    .from('document_ingestions')
    .select('created_at, status')
    .gte('created_at', since.toISOString())
    .limit(5000);
  if (error) throw error;

  const buckets = new Map<string, IngestionThroughputPoint>();
  for (let i = 0; i < days; i += 1) {
    const d = new Date(since);
    d.setDate(since.getDate() + i);
    const day = diaLocal(d);
    buckets.set(day, { day, ready: 0, error: 0, total: 0 });
  }

  for (const row of (data ?? []) as DbRow[]) {
    const day = diaLocal(new Date(row.created_at));
    const bucket = buckets.get(day);
    if (!bucket) continue;
    bucket.total += 1;
    if (row.status === 'ready') bucket.ready += 1;
    if (row.status === 'error') bucket.error += 1;
  }
  return Array.from(buckets.values());
}
