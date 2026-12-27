/**
 * notesService — CRUD para `notebook_notes` + sincronização de `knowledge_links`
 * (backlinks estilo Obsidian). Também expõe hooks React Query.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';
import { carimboDoInquilino } from '@/lib/inquilino';
import { extractLinks, type ParsedWikilink, type WikilinkTargetType } from '@/lib/wikilink';

export interface NotebookNote {
  id: string;
  workspace_id: string;
  collection_id: string;
  title: string;
  body_md: string;
  tags: string[];
  created_by: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface KnowledgeLink {
  id: string;
  workspace_id: string;
  source_type: 'note' | 'document' | 'entity' | 'chunk';
  source_id: string;
  target_type: 'note' | 'document' | 'entity' | 'chunk' | 'tag';
  target_id: string | null;
  target_label: string | null;
  link_kind: 'wikilink' | 'mention' | 'tag' | 'semantic' | 'manual';
  context: string | null;
  created_at: string;
}

// ─── CRUD ──────────────────────────────────────────────────────────────
/**
 * Teto de notas lidas por coleção. `listNotes` alimenta as visões que precisam
 * do conjunto inteiro — Bases (tabela e colunas dinâmicas), Kanban (todas as
 * colunas) e o grafo local — então **paginar aqui deixaria essas telas
 * erradas**: uma página de 50 mostraria 50 notas como se fossem todas. O teto
 * protege o payload e o `total` diz à tela quando há mais.
 */
export const NOTES_SCAN_CAP = 2000;

export interface ListNotesResult {
  data: NotebookNote[];
  total: number;
  /** true quando a coleção tem mais notas que `NOTES_SCAN_CAP`. */
  truncated: boolean;
}

export async function listNotes(
  collectionId: string,
  options: { incluirArquivadas?: boolean; limit?: number; offset?: number } = {},
): Promise<ListNotesResult> {
  const { incluirArquivadas = true, limit = NOTES_SCAN_CAP, offset = 0 } = options;
  let q = supabaseExternal
    .from('notebook_notes')
    .select('*', { count: 'exact' })
    .eq('collection_id', collectionId);
  // Ordenar por `is_archived` e depois paginar mostrava a primeira página cheia
  // de notas arquivadas. Quem quer só as ativas filtra no servidor.
  if (!incluirArquivadas) q = q.eq('is_archived', false);
  const { data, error, count } = await q
    .order('is_archived', { ascending: true })
    .order('updated_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  const rows = (data ?? []) as NotebookNote[];
  const total = count ?? rows.length;
  return { data: rows, total, truncated: total > offset + rows.length };
}

export async function getNote(id: string): Promise<NotebookNote | null> {
  const { data, error } = await supabaseExternal
    .from('notebook_notes')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return (data as NotebookNote | null) ?? null;
}

export async function createNote(input: {
  workspaceId: string;
  collectionId: string;
  title: string;
  body_md?: string;
  /** Dia (`AAAA-MM-DD`) quando a nota é a Daily Note dele. */
  diaDaNota?: string;
}): Promise<NotebookNote> {
  const { data, error } = await supabaseExternal
    .from('notebook_notes')
    .insert({
      ...(await carimboDoInquilino(input.workspaceId)),
      collection_id: input.collectionId,
      title: input.title.trim() || 'Nova nota',
      body_md: input.body_md ?? '',
      ...(input.diaDaNota && { is_daily: true, note_date: input.diaDaNota }),
    })
    .select('*')
    .single();
  if (error) throw error;
  await logAudit('note.created', data!.id, { title: input.title });
  return data as NotebookNote;
}

export async function updateNote(
  id: string,
  patch: Partial<Pick<NotebookNote, 'title' | 'body_md' | 'tags' | 'is_archived'>>,
): Promise<NotebookNote> {
  const { data, error } = await supabaseExternal
    .from('notebook_notes')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return data as NotebookNote;
}

export async function deleteNote(id: string): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('notebook_notes')
    .delete()
    .eq('id', id)
    .select('id');
  if (error) throw error;
  // A RLS filtra a linha sem devolver erro: zero linhas = nada foi apagado.
  if (!data?.length) throw new Error('Você não tem permissão para excluir esta nota');
  await logAudit('note.deleted', id, {});
}

// ─── Link sync ─────────────────────────────────────────────────────────

/** Resolve label→id conforme tipo dentro do escopo do workspace/notebook. */
async function resolveTarget(
  _workspaceId: string,
  collectionId: string,
  link: ParsedWikilink,
): Promise<{ id: string | null; label: string }> {
  const label = link.label.trim();
  if (link.targetType === 'note') {
    const { data, error } = await supabaseExternal
      .from('notebook_notes')
      .select('id')
      .eq('collection_id', collectionId)
      .ilike('title', label)
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return { id: (data?.id as string | undefined) ?? null, label };
  }
  if (link.targetType === 'document') {
    const { data, error } = await supabaseExternal
      .from('documents')
      .select('id')
      .ilike('title', `%${label}%`)
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return { id: (data?.id as string | undefined) ?? null, label };
  }
  if (link.targetType === 'entity') {
    const { data, error } = await supabaseExternal
      .from('knowledge_entities')
      .select('id')
      .ilike('name', label)
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return { id: (data?.id as string | undefined) ?? null, label };
  }
  return { id: null, label };
}

const TYPE_MAP: Record<WikilinkTargetType, KnowledgeLink['target_type']> = {
  note: 'note',
  document: 'document',
  entity: 'entity',
  tag: 'tag',
};

/**
 * Reprocessa a rede de links da nota: apaga arestas antigas e insere as
 * novas com base no markdown atual. Também sincroniza `tags` na própria
 * nota (persistência denormalizada para filtros rápidos).
 */
export async function syncNoteLinks(note: NotebookNote): Promise<void> {
  const { wikilinks, tags } = extractLinks(note.body_md);

  // Se este delete falhar em silêncio, o insert abaixo duplica a rede de links
  // da nota em vez de substituí-la.
  const { error: erroApagarArestas } = await supabaseExternal
    .from('knowledge_links')
    .delete()
    .eq('source_type', 'note')
    .eq('source_id', note.id);
  if (erroApagarArestas) throw erroApagarArestas;

  const rows: Array<Omit<KnowledgeLink, 'id' | 'created_at'>> = [];
  for (const l of wikilinks) {
    const { id, label } = await resolveTarget(note.workspace_id, note.collection_id, l);
    rows.push({
      workspace_id: note.workspace_id,
      source_type: 'note',
      source_id: note.id,
      target_type: TYPE_MAP[l.targetType],
      target_id: id,
      target_label: label,
      link_kind: 'wikilink',
      context: l.context,
    });
  }
  for (const t of tags) {
    rows.push({
      workspace_id: note.workspace_id,
      source_type: 'note',
      source_id: note.id,
      target_type: 'tag',
      target_id: null,
      target_label: t,
      link_kind: 'tag',
      context: null,
    });
  }

  if (rows.length > 0) {
    // GUARD: best-effort — o vinculo e derivado do conteudo da nota.
    try {
      const { user_id } = await carimboDoInquilino(note.workspace_id);
      const { error } = await supabaseExternal
        .from('knowledge_links')
        .insert(rows.map((r) => ({ ...r, user_id })));
      if (error) throw new Error(error.message);
    } catch (e) {
      logger.warn('syncNoteLinks.insert.failed', { error: (e as Error).message });
    }
  }

  // Persistir tags denormalizadas na nota
  if (JSON.stringify(tags) !== JSON.stringify(note.tags ?? [])) {
    const { error: erroTags } = await supabaseExternal
      .from('notebook_notes')
      .update({ tags })
      .eq('id', note.id);
    if (erroTags) throw erroTags;
  }

  await logAudit('note.linked', note.id, { wikilinks: wikilinks.length, tags: tags.length });
}

// ─── Backlinks ─────────────────────────────────────────────────────────
export interface Backlink {
  id: string;
  source_type: KnowledgeLink['source_type'];
  source_id: string;
  source_title: string;
  link_kind: KnowledgeLink['link_kind'];
  context: string | null;
  created_at: string;
}

/** Lote de ids por `.in()`. Acima disso o PostgREST responde 414 (URI longa). */
const ID_BATCH = 200;

/** Teto de backlinks lidos. A tabela exibe por páginas; o teto é o último recurso. */
export const BACKLINKS_PAGE_DEFAULT = 50;
/** Teto de links de saída lidos para desenhar o grafo local. */
export const OUTGOING_LINKS_CAP = 500;

async function fetchTitles(
  table: 'notebook_notes' | 'documents',
  ids: string[],
): Promise<Map<string, string>> {
  const unique = Array.from(new Set(ids));
  const titles = new Map<string, string>();
  for (let i = 0; i < unique.length; i += ID_BATCH) {
    const batch = unique.slice(i, i + ID_BATCH);
    const { data, error } = await supabaseExternal
      .from(table)
      .select('id,title')
      .in('id', batch);
    if (error) throw error;
    for (const r of (data ?? []) as Array<{ id: string; title: string }>)
      titles.set(r.id, r.title);
  }
  return titles;
}

export async function listBacklinks(
  targetType: 'note' | 'document',
  targetId: string,
  options: { limit?: number; offset?: number } = {},
): Promise<{ data: Backlink[]; total: number }> {
  const { limit = BACKLINKS_PAGE_DEFAULT, offset = 0 } = options;
  const { data, error, count } = await supabaseExternal
    .from('knowledge_links')
    .select('id, source_type, source_id, link_kind, context, created_at', { count: 'exact' })
    .eq('target_type', targetType)
    .eq('target_id', targetId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  const rows = (data ?? []) as Array<Omit<Backlink, 'source_title'>>;
  const total = count ?? rows.length;
  if (rows.length === 0) return { data: [], total };

  // Hidratar títulos das notas de origem (documento raramente é source)
  // Hidratar títulos das notas de origem (documento raramente é source). Os ids
  // vão em lotes: um `.in()` único com centenas de ids estourava a URI.
  const noteIds = rows.filter((r) => r.source_type === 'note').map((r) => r.source_id);
  const docIds = rows.filter((r) => r.source_type === 'document').map((r) => r.source_id);
  const [notas, docs] = await Promise.all([
    noteIds.length > 0 ? fetchTitles('notebook_notes', noteIds) : Promise.resolve(new Map()),
    docIds.length > 0 ? fetchTitles('documents', docIds) : Promise.resolve(new Map()),
  ]);
  const titles = new Map<string, string>([...notas, ...docs]);

  return {
    data: rows.map((r) => ({ ...r, source_title: titles.get(r.source_id) ?? '(sem título)' })),
    total,
  };
}

// ─── Outgoing links (para grafo local) ─────────────────────────────────
export interface OutgoingLink {
  id: string;
  target_type: KnowledgeLink['target_type'];
  target_id: string | null;
  target_label: string | null;
  link_kind: KnowledgeLink['link_kind'];
}

export async function listOutgoingLinks(
  sourceId: string,
  limit = OUTGOING_LINKS_CAP,
): Promise<OutgoingLink[]> {
  const { data, error } = await supabaseExternal
    .from('knowledge_links')
    .select('id, target_type, target_id, target_label, link_kind')
    .eq('source_type', 'note')
    .eq('source_id', sourceId)
    .order('id')
    .range(0, limit - 1);
  if (error) throw error;
  return (data ?? []) as OutgoingLink[];
}

export function useOutgoingLinks(noteId: string | null) {
  return useQuery({
    queryKey: ['outgoing-links', noteId],
    queryFn: () => (noteId ? listOutgoingLinks(noteId) : Promise.resolve([])),
    enabled: !!noteId,
    staleTime: 15_000,
  });
}

// ─── Auditoria ─────────────────────────────────────────────────────────
async function logAudit(
  action: string,
  resourceId: string,
  meta: Record<string, unknown>,
): Promise<void> {
  try {
    // Best-effort de propósito: falha de auditoria não impede o usuário de
    // salvar a nota. Mas o RPC devolve o erro em `{ error }` sem lançar, então
    // sem esta leitura a perda da trilha era invisível.
    const { error } = await supabaseExternal.rpc('log_audit_entry', {
      p_action: action,
      p_entity_type: 'note',
      p_entity_id: resourceId,
      p_metadata: JSON.parse(JSON.stringify(meta)),
    });
    // GUARD: best-effort deliberado — auditoria nao bloqueia a acao.
    if (error) logger.error('audit.note.failed', { action, error: error.message });
  } catch (e) {
    logger.warn('audit.note.failed', { action, error: e instanceof Error ? e.message : String(e) });
  }
}

// ─── React Query hooks ────────────────────────────────────────────────
export function useNotes(collectionId: string | null) {
  return useQuery({
    queryKey: ['notes', collectionId],
    queryFn: () =>
      collectionId ? listNotes(collectionId).then((r) => r.data) : Promise.resolve([]),
    enabled: !!collectionId,
    staleTime: 15_000,
  });
}

export function useNote(id: string | null) {
  return useQuery({
    queryKey: ['note', id],
    queryFn: () => (id ? getNote(id) : Promise.resolve(null)),
    enabled: !!id,
  });
}

export function useBacklinks(targetType: 'note' | 'document', targetId: string | null) {
  return useQuery({
    queryKey: ['backlinks', targetType, targetId],
    queryFn: () =>
      targetId
        ? listBacklinks(targetType, targetId).then((r) => r.data)
        : Promise.resolve([] as Backlink[]),
    enabled: !!targetId,
    staleTime: 15_000,
  });
}

export function useCreateNote(collectionId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { workspaceId: string; title: string; body_md?: string }) => {
      if (!collectionId) throw new Error('Notebook não selecionado');
      return createNote({ ...input, collectionId });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notes', collectionId] }),
  });
}

export function useUpdateNote(collectionId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      patch,
      syncLinks,
    }: {
      id: string;
      patch: Partial<NotebookNote>;
      syncLinks?: boolean;
    }) => {
      const updated = await updateNote(id, patch);
      if (syncLinks) await syncNoteLinks(updated);
      return updated;
    },
    onSuccess: (n) => {
      qc.invalidateQueries({ queryKey: ['notes', collectionId] });
      qc.invalidateQueries({ queryKey: ['note', n.id] });
      qc.invalidateQueries({ queryKey: ['backlinks'] });
    },
  });
}
