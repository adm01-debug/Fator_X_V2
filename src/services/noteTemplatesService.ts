/**
 * noteTemplatesService — CRUD e hooks React Query para
 * `notebook_note_templates`, além do utilitário para instanciar
 * uma nova nota a partir de um template.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';
import { carimboDoInquilino } from '@/lib/inquilino';
import { applyTemplate, todayIso } from '@/lib/templateEngine';
import { createNote, updateNote, type NotebookNote } from '@/services/notesService';

export interface NoteTemplate {
  id: string;
  workspace_id: string;
  collection_id: string | null;
  name: string;
  description: string | null;
  title_pattern: string;
  body_md: string;
  tags: string[];
  scope: 'workspace' | 'notebook';
  is_builtin: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export async function listTemplates(
  workspaceId: string,
  collectionId?: string | null,
  options: { limit?: number; offset?: number } = {},
): Promise<{ data: NoteTemplate[]; total: number }> {
  const { limit = 200, offset = 0 } = options;
  let q = supabaseExternal
    .from('notebook_note_templates')
    .select('*', { count: 'exact' })
    .eq('workspace_id', workspaceId);
  if (collectionId) {
    q = q.or(`collection_id.eq.${collectionId},collection_id.is.null`);
  }
  const { data, error, count } = await q
    .order('is_builtin', { ascending: false })
    .order('name')
    .range(offset, offset + limit - 1);
  if (error) throw error;
  const rows = (data ?? []) as NoteTemplate[];
  return { data: rows, total: count ?? rows.length };
}

export async function createTemplate(
  input: Omit<NoteTemplate, 'id' | 'created_at' | 'updated_at' | 'is_builtin' | 'created_by'>,
): Promise<NoteTemplate> {
  const { data, error } = await supabaseExternal
    .from('notebook_note_templates')
    .insert({ ...input, ...(await carimboDoInquilino(input.workspace_id)), is_builtin: false })
    .select('*')
    .single();
  if (error) throw error;
  return data as NoteTemplate;
}

export async function updateTemplate(
  id: string,
  patch: Partial<
    Pick<
      NoteTemplate,
      'name' | 'description' | 'title_pattern' | 'body_md' | 'tags' | 'scope' | 'collection_id'
    >
  >,
): Promise<NoteTemplate> {
  const { data, error } = await supabaseExternal
    .from('notebook_note_templates')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return data as NoteTemplate;
}

export async function deleteTemplate(id: string): Promise<void> {
  const { error } = await supabaseExternal.from('notebook_note_templates').delete().eq('id', id);
  if (error) throw error;
}

// ─── Instanciação a partir do template ────────────────────────────────
export async function instantiateTemplate(params: {
  template: NoteTemplate;
  workspaceId: string;
  collectionId: string;
  titleInput?: string;
  userEmail?: string;
  /** Dia (`AAAA-MM-DD`) quando a nota é a Daily Note dele. */
  diaDaNota?: string;
}): Promise<NotebookNote> {
  const ctx = {
    title: params.titleInput?.trim() || params.template.name,
    user: params.userEmail ?? '',
  };
  const title = applyTemplate(params.template.title_pattern, ctx);
  const body = applyTemplate(params.template.body_md, ctx);
  const note = await createNote({
    workspaceId: params.workspaceId,
    collectionId: params.collectionId,
    title,
    body_md: body,
    diaDaNota: params.diaDaNota,
  });
  if (params.template.tags.length > 0) {
    return updateNote(note.id, { tags: params.template.tags });
  }
  return note;
}

// ─── Daily Note ───────────────────────────────────────────────────────
export async function openOrCreateDailyNote(params: {
  workspaceId: string;
  collectionId: string;
  userEmail?: string;
}): Promise<NotebookNote> {
  const today = todayIso();
  const { data: existing, error: findErr } = await supabaseExternal
    .from('notebook_notes')
    .select('*')
    .eq('collection_id', params.collectionId)
    .eq('is_daily', true)
    .eq('note_date', today)
    // Sem índice único no banco pode haver duas do mesmo dia: abre sempre a primeira.
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (findErr) throw findErr;
  if (existing) return existing as NotebookNote;

  // Procurar template Daily Note do workspace; o built-in vem antes de um homônimo
  const { data: tpl, error: erroTemplate } = await supabaseExternal
    .from('notebook_note_templates')
    .select('*')
    .eq('workspace_id', params.workspaceId)
    .eq('name', 'Daily Note')
    .order('is_builtin', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (erroTemplate) throw erroTemplate;

  const template = (tpl as NoteTemplate | null) ?? {
    id: '',
    workspace_id: params.workspaceId,
    collection_id: null,
    name: 'Daily Note',
    description: null,
    title_pattern: '{{date}}',
    body_md: `# {{date}}\n\n## 🎯 Foco do dia\n- \n\n## ✅ Tarefas\n- [ ] \n`,
    tags: ['daily'],
    scope: 'workspace' as const,
    is_builtin: true,
    created_by: null,
    created_at: '',
    updated_at: '',
  };

  const note = await instantiateTemplate({
    template,
    workspaceId: params.workspaceId,
    collectionId: params.collectionId,
    userEmail: params.userEmail,
    // Já nasce marcada: marcar depois, em outro update, deixava nota solta quando ele
    // falhava e a abertura seguinte criava mais uma.
    diaDaNota: today,
  });

  try {
    // Best-effort de propósito, mas com log: handler vazio é proibido.
    const { error: erroAuditoria } = await supabaseExternal.rpc('log_audit_entry', {
      p_action: 'note.daily.opened',
      p_entity_type: 'note',
      p_entity_id: note.id,
      p_metadata: { date: today },
    });
    if (erroAuditoria) {
      logger.error('audit.note.daily.failed', { error: erroAuditoria.message });
    }
  } catch (e) {
    logger.error('audit.note.daily.failed', {
      error: e instanceof Error ? e.message : String(e),
    });
  }
  return note;
}

// ─── React Query hooks ────────────────────────────────────────────────
export function useTemplates(workspaceId: string | null, collectionId: string | null) {
  return useQuery({
    queryKey: ['note-templates', workspaceId, collectionId],
    queryFn: () =>
      workspaceId
        ? listTemplates(workspaceId, collectionId).then((r) => r.data)
        : Promise.resolve([] as NoteTemplate[]),
    enabled: !!workspaceId,
    staleTime: 30_000,
  });
}

export function useCreateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createTemplate,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['note-templates'] }),
  });
}

export function useUpdateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; patch: Parameters<typeof updateTemplate>[1] }) =>
      updateTemplate(v.id, v.patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['note-templates'] }),
  });
}

export function useDeleteTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deleteTemplate,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['note-templates'] }),
  });
}
