import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';

/**
 * Página padrão das listagens da ajuda/fórum. Esta é a única tela da onda cujo
 * conteúdo cresce por volume de gente (posts de um tópico popular, versões de um
 * artigo muito editado) e não por ação de operador interno.
 */
export const KB_PAGE_SIZE = 50;

/**
 * Leitura completa em páginas — para onde paginar em tela seria **errado**:
 * busca do visitante (filtrar só a primeira página esconde resultado) e contagem
 * exibida na tela (`N respostas` viraria o tamanho da página).
 */
async function lerTudo<T>(
  pagina: (from: number, to: number) => PromiseLike<unknown>,
): Promise<T[]> {
  const out: T[] = [];
  for (let offset = 0; ; offset += KB_PAGE_SIZE) {
    const { data, error } = (await pagina(offset, offset + KB_PAGE_SIZE - 1)) as {
      data: T[] | null;
      error: unknown;
    };
    if (error) throw error;
    const lote = data ?? [];
    out.push(...lote);
    if (lote.length < KB_PAGE_SIZE) return out;
  }
}

// ============ Help Centers ============
export async function listHelpCenters(workspaceId: string) {
  const { data, error } = await supabaseExternal
    .from('help_centers')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false })
    .limit(KB_PAGE_SIZE);
  if (error) throw error;
  return data ?? [];
}

export async function getHelpCenterBySlug(slug: string) {
  const { data, error } = await supabaseExternal
    .from('help_centers')
    .select('*')
    .eq('slug', slug)
    .eq('is_published', true)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function createHelpCenter(payload: {
  workspace_id: string;
  knowledge_base_id?: string | null;
  slug: string;
  title: string;
  description?: string;
  primary_color?: string;
  logo_url?: string | null;
  custom_domain?: string | null;
}) {
  const { data, error } = await supabaseExternal
    .from('help_centers')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateHelpCenter(id: string, patch: Record<string, unknown>) {
  const { data, error } = await supabaseExternal
    .from('help_centers')
    .update(patch as never)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteHelpCenter(id: string) {
  const { error } = await supabaseExternal.from('help_centers').delete().eq('id', id);
  if (error) throw error;
}

// ============ Articles ============
export async function listArticles(
  knowledgeBaseId: string,
  opts?: { status?: string; language?: string },
) {
  let q = supabaseExternal
    .from('kb_articles')
    .select('*')
    .eq('knowledge_base_id', knowledgeBaseId)
    .order('updated_at', { ascending: false });
  if (opts?.status) q = q.eq('status', opts.status);
  if (opts?.language) q = q.eq('language', opts.language);
  q = q.limit(KB_PAGE_SIZE);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export async function listPublicArticles(helpCenterId: string, language = 'pt-BR') {
  // Leitura completa e não página: a busca do visitante filtra no cliente em
  // cima deste resultado — devolver só 50 faria o termo digitado "não existir"
  // por estar na página 2. Cada linha é leve (sem corpo do artigo).
  return lerTudo((from, to) =>
    supabaseExternal
      .from('kb_articles')
      .select('id,slug,title,excerpt,view_count,helpful_count,tags,updated_at')
      .eq('help_center_id', helpCenterId)
      .eq('status', 'published')
      .eq('language', language)
      .order('updated_at', { ascending: false })
      .order('id')
      .range(from, to),
  );
}

export async function getArticle(id: string) {
  const { data, error } = await supabaseExternal
    .from('kb_articles')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function getPublicArticleBySlug(
  helpCenterId: string,
  slug: string,
  language = 'pt-BR',
) {
  const { data, error } = await supabaseExternal
    .from('kb_articles')
    .select('*')
    .eq('help_center_id', helpCenterId)
    .eq('slug', slug)
    .eq('language', language)
    .eq('status', 'published')
    .maybeSingle();
  if (error) throw error;
  if (data) {
    // Contador de visualização: best-effort de propósito. Falhar aqui não pode
    // impedir o leitor de abrir o artigo na rota pública do Help Center — mas
    // sem log a perda da métrica era invisível.
    const { error: erroContador } = await supabaseExternal
      .from('kb_articles')
      .update({ view_count: (data.view_count ?? 0) + 1 })
      .eq('id', data.id);
    if (erroContador) {
      logger.error('kb.article.viewCount.failed', {
        articleId: data.id,
        error: erroContador.message,
      });
    }
  }
  return data;
}

export async function createArticle(payload: {
  knowledge_base_id: string;
  help_center_id?: string | null;
  slug: string;
  title: string;
  excerpt?: string;
  content_json?: unknown;
  content_html?: string;
  language?: string;
  tags?: string[];
}) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data, error } = await supabaseExternal
    .from('kb_articles')
    .insert({ ...payload, author_id: user?.id, content_json: payload.content_json ?? {} } as never)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateArticle(id: string, patch: Record<string, unknown>) {
  const { data, error } = await supabaseExternal
    .from('kb_articles')
    .update(patch as never)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteArticle(id: string) {
  const { error } = await supabaseExternal.from('kb_articles').delete().eq('id', id);
  if (error) throw error;
}

export async function rateArticle(id: string, helpful: boolean) {
  const article = await getArticle(id);
  if (!article) return;
  const field = helpful ? 'helpful_count' : 'not_helpful_count';
  const current = (article as unknown as Record<string, number>)[field] ?? 0;
  // Aqui a gravação é o produto do clique "isto foi útil?": engolir o erro
  // deixava o usuário com a avaliação aparentemente registrada e nada no banco.
  const { error } = await supabaseExternal
    .from('kb_articles')
    .update({ [field]: current + 1 } as never)
    .eq('id', id);
  if (error) throw error;
}

// ============ Versions ============
export async function listArticleVersions(articleId: string) {
  const { data, error } = await supabaseExternal
    .from('kb_article_versions')
    .select('*')
    .eq('article_id', articleId)
    .order('version', { ascending: false })
    .limit(KB_PAGE_SIZE);
  if (error) throw error;
  return data ?? [];
}

export async function getArticleVersion(id: string) {
  const { data, error } = await supabaseExternal
    .from('kb_article_versions')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

// ============ Translations ============
export async function listTranslations(articleId: string) {
  const { data, error } = await supabaseExternal
    .from('kb_translations')
    .select('*')
    .eq('article_id', articleId)
    .order('language')
    .limit(KB_PAGE_SIZE);
  if (error) throw error;
  return data ?? [];
}

export async function translateArticle(articleId: string, targetLanguage: string) {
  const { data, error } = await supabaseExternal.functions.invoke('kb-translate-article', {
    body: { article_id: articleId, target_language: targetLanguage },
  });
  if (error) throw error;
  return data;
}

export async function markTranslationReviewed(id: string) {
  const { error } = await supabaseExternal
    .from('kb_translations')
    .update({ reviewed: true })
    .eq('id', id);
  if (error) throw error;
}

// ============ Query Gaps ============
export async function listQueryGaps(knowledgeBaseId: string, status?: string) {
  let q = supabaseExternal
    .from('kb_query_gaps')
    .select('*')
    .eq('knowledge_base_id', knowledgeBaseId)
    .order('occurrences', { ascending: false })
    .limit(KB_PAGE_SIZE);
  if (status) q = q.eq('status', status);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export async function analyzeQueryGaps(knowledgeBaseId: string) {
  const { data, error } = await supabaseExternal.functions.invoke('kb-analyze-gaps', {
    body: { knowledge_base_id: knowledgeBaseId },
  });
  if (error) throw error;
  return data;
}

export async function updateGapStatus(id: string, status: string, resolvedArticleId?: string) {
  const { error } = await supabaseExternal
    .from('kb_query_gaps')
    .update({ status, resolved_article_id: resolvedArticleId ?? null })
    .eq('id', id);
  if (error) throw error;
}

// ============ Forum ============
// A leitura pública passa pelas views com máscara de PII (migration 20260418162623):
// author_name que pareça e-mail é devolvido como 'Membro'. As views são security_invoker,
// então a RLS de forum_threads/forum_posts (migration 20260724000006) continua valendo e
// só libera thread/post publicado (ou o próprio autor). As escritas seguem nas tabelas.
export interface ForumThreadRow {
  id: string;
  help_center_id: string;
  author_id: string;
  author_name: string;
  title: string;
  body: string;
  category: string | null;
  is_pinned: boolean;
  is_locked: boolean;
  is_resolved: boolean;
  view_count: number;
  reply_count: number;
  upvotes: number;
  last_activity_at: string;
  created_at: string;
}

export interface ForumPostRow {
  id: string;
  thread_id: string;
  author_id: string;
  author_name: string;
  body: string;
  is_answer: boolean;
  upvotes: number;
  parent_post_id: string | null;
  created_at: string;
  updated_at: string;
}

export async function listThreads(helpCenterId: string): Promise<ForumThreadRow[]> {
  const { data, error } = await supabaseExternal
    .from('forum_threads_safe')
    .select('*')
    .eq('help_center_id', helpCenterId)
    .order('is_pinned', { ascending: false })
    .order('last_activity_at', { ascending: false })
    .order('id')
    .limit(KB_PAGE_SIZE);
  if (error) throw error;
  return (data ?? []) as unknown as ForumThreadRow[];
}

export async function getThread(id: string): Promise<ForumThreadRow | null> {
  const { data, error } = await supabaseExternal
    .from('forum_threads_safe')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (data) {
    // Contador de visualização: best-effort, como no artigo público.
    const { error: erroContador } = await supabaseExternal
      .from('forum_threads')
      .update({ view_count: (data.view_count ?? 0) + 1 })
      .eq('id', id);
    if (erroContador) {
      logger.error('forum.thread.viewCount.failed', { threadId: id, error: erroContador.message });
    }
  }
  return (data as unknown as ForumThreadRow) ?? null;
}

export async function listPosts(threadId: string): Promise<ForumPostRow[]> {
  // Ordem cronológica preservada (a conversa começa no post mais antigo) e leitura
  // completa porque o cabeçalho do tópico exibe o número de respostas: devolver a
  // primeira página diria "50 respostas" num tópico de 200.
  return lerTudo<ForumPostRow>((from, to) =>
    supabaseExternal
      .from('forum_posts_safe')
      .select('*')
      .eq('thread_id', threadId)
      .order('created_at', { ascending: true })
      .order('id')
      .range(from, to),
  );
}

export async function createThread(payload: {
  help_center_id: string;
  title: string;
  body: string;
  category?: string;
  author_name?: string;
}) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Login necessário');
  const { data, error } = await supabaseExternal
    .from('forum_threads')
    .insert({
      ...payload,
      author_id: user.id,
      author_name: payload.author_name ?? user.email?.split('@')[0] ?? 'Usuário',
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function createPost(payload: {
  thread_id: string;
  body: string;
  parent_post_id?: string | null;
  author_name?: string;
}) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Login necessário');
  const { data, error } = await supabaseExternal
    .from('forum_posts')
    .insert({
      ...payload,
      author_id: user.id,
      author_name: payload.author_name ?? user.email?.split('@')[0] ?? 'Usuário',
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

/**
 * Marca o post como resposta aceita e resolve a thread.
 *
 * São duas escritas independentes e o client PostgREST não tem transação, então
 * não há como torná-las atômicas daqui. O que esta função garante é que o
 * chamador saiba o que aconteceu: se a segunda falhar, o post já está marcado e
 * a thread **não** está resolvida, e isso é relatado em vez de virar sucesso.
 * A atomicidade de verdade exige um RPC `SECURITY DEFINER` no banco — é DDL e
 * depende do dono.
 */
export async function markAsAnswer(postId: string, threadId: string) {
  const { error: erroPost } = await supabaseExternal
    .from('forum_posts')
    .update({ is_answer: true })
    .eq('id', postId);
  if (erroPost) throw erroPost;

  const { error: erroThread } = await supabaseExternal
    .from('forum_threads')
    .update({ is_resolved: true })
    .eq('id', threadId);
  if (erroThread) {
    // `new Error(msg, { cause })` exige lib ES2022; o projeto compila abaixo
    // disso, então o código do Postgres vai no texto.
    throw new Error(
      `Resposta marcada, mas a thread não foi resolvida: ${erroThread.message}` +
        (erroThread.code ? ` (${erroThread.code})` : ''),
    );
  }
}

// ============ Saúde de embeddings dos chunks ============
// `rag-embed-backfill` reprocessa chunk 'pending'/'failed' até 5 tentativas e
// então o marca como dead-letter. Sem esta leitura, chunk morto é invisível:
// o documento fica no banco mas nunca é achado pela busca.

export interface EmbeddingHealth {
  pending: number;
  failed_retryable: number;
  dead_letter: number;
}

// Escopo por workspace: chunk -> document -> collection -> knowledge_base.
// Sem isso o card contaria chunks de outras organiza??es (a RLS filtra o
// resultado, mas o universo do admin precisa ser declarado explicitamente).
async function workspaceDocumentIds(workspaceId: string): Promise<string[]> {
  const { data: kbs, error: kbErr } = await supabaseExternal
    .from('knowledge_bases')
    .select('id')
    .eq('workspace_id', workspaceId);
  if (kbErr) throw kbErr;
  const kbIds = (kbs ?? []).map((k: { id: string }) => k.id);
  if (kbIds.length === 0) return [];

  const { data: cols, error: colErr } = await supabaseExternal
    .from('collections')
    .select('id')
    .in('knowledge_base_id', kbIds);
  if (colErr) throw colErr;
  const colIds = (cols ?? []).map((c: { id: string }) => c.id);
  if (colIds.length === 0) return [];

  const { data: docs, error: docErr } = await supabaseExternal
    .from('documents')
    .select('id')
    .in('collection_id', colIds);
  if (docErr) throw docErr;
  return (docs ?? []).map((d: { id: string }) => d.id);
}

export async function getEmbeddingHealth(workspaceId: string): Promise<EmbeddingHealth> {
  const docIds = await workspaceDocumentIds(workspaceId);
  if (docIds.length === 0) {
    return { pending: 0, failed_retryable: 0, dead_letter: 0 };
  }

  const [pending, failedRetryable, deadLetter] = await Promise.all([
    supabaseExternal
      .from('chunks')
      .select('id', { count: 'exact', head: true })
      .in('document_id', docIds)
      .is('embedding', null)
      .eq('embedding_status', 'pending'),
    supabaseExternal
      .from('chunks')
      .select('id', { count: 'exact', head: true })
      .in('document_id', docIds)
      .is('embedding', null)
      .eq('embedding_status', 'failed')
      .lt('embed_attempts', 5),
    supabaseExternal
      .from('chunks')
      .select('id', { count: 'exact', head: true })
      .in('document_id', docIds)
      .is('embedding', null)
      .gte('embed_attempts', 5),
  ]);

  for (const r of [pending, failedRetryable, deadLetter]) if (r.error) throw r.error;

  return {
    pending: pending.count ?? 0,
    failed_retryable: failedRetryable.count ?? 0,
    dead_letter: deadLetter.count ?? 0,
  };
}

export async function listDeadLetterChunks(workspaceId: string, limit = 20) {
  const docIds = await workspaceDocumentIds(workspaceId);
  if (docIds.length === 0) return [];
  const { data, error } = await supabaseExternal
    .from('chunks')
    .select(
      'id, document_id, chunk_index, embed_attempts, embed_last_error, embed_last_attempt_at, content',
    )
    .in('document_id', docIds)
    .is('embedding', null)
    .gte('embed_attempts', 5)
    .order('embed_last_attempt_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}

/** Devolve o chunk ao retry do backfill: zera o contador e volta o status. */
export async function retryDeadLetterChunk(chunkId: string) {
  const { error } = await supabaseExternal
    .from('chunks')
    .update({ embed_attempts: 0, embed_last_error: null, embedding_status: 'pending' } as never)
    .eq('id', chunkId);
  if (error) throw error;
}
