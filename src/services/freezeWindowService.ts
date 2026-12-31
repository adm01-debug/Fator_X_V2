import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { asJson } from '@/lib/supabaseExtended';

/**
 * Página padrão das listagens de GRC/resiliência. São tabelas de registro
 * operacional (dezenas a centenas de linhas) abertas numa tabela de tela; o teto
 * existe para nenhuma delas varrer a tabela quando o registro crescer.
 */
const GRC_PAGE_SIZE = 50;

export interface FreezeWindow {
  id: string;
  workspace_id: string;
  name: string;
  reason: string | null;
  starts_at: string;
  ends_at: string;
  allow_emergency: boolean;
  created_by: string;
  created_at: string;
}

/**
 * Janelas de congelamento do workspace. Os contadores da tela (ativas, agendadas,
 * expiradas) contam esta lista, então a leitura vai até o fim em páginas de
 * `GRC_PAGE_SIZE` em vez de um teto.
 */
export async function listFreezeWindows(workspaceId: string): Promise<FreezeWindow[]> {
  const out: FreezeWindow[] = [];
  for (let from = 0; ; from += GRC_PAGE_SIZE) {
    const { data, error } = await supabaseExternal
      .from('freeze_windows')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('starts_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + GRC_PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as FreezeWindow[];
    out.push(...page);
    if (page.length < GRC_PAGE_SIZE) break;
  }
  return out;
}

export async function createFreezeWindow(
  workspaceId: string,
  input: {
    name: string;
    reason?: string | null;
    starts_at: string;
    ends_at: string;
    allow_emergency?: boolean;
  },
): Promise<FreezeWindow> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) throw new Error('Sessão inválida');
  const { data, error } = await supabaseExternal
    .from('freeze_windows')
    .insert(
      asJson({
        workspace_id: workspaceId,
        // `title` é NOT NULL sem default no banco; a tela só pede o nome.
        title: input.name,
        name: input.name,
        reason: input.reason ?? null,
        starts_at: input.starts_at,
        ends_at: input.ends_at,
        allow_emergency: input.allow_emergency ?? true,
        created_by: userId,
      }),
    )
    .select()
    .single();
  if (error) throw error;
  return data as FreezeWindow;
}

export async function updateFreezeWindow(
  id: string,
  patch: Partial<
    Pick<FreezeWindow, 'allow_emergency' | 'name' | 'reason' | 'starts_at' | 'ends_at'>
  >,
): Promise<FreezeWindow> {
  const { data, error } = await supabaseExternal
    .from('freeze_windows')
    .update(patch)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data as FreezeWindow;
}

export async function deleteFreezeWindow(id: string): Promise<void> {
  const { error } = await supabaseExternal.from('freeze_windows').delete().eq('id', id);
  if (error) throw error;
}
