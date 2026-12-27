import { fromTable } from '@/lib/supabaseExtended';
import { carimboDoInquilino, type CarimboDoInquilino } from '@/lib/inquilino';

type TabelaPai =
  | 'collections'
  | 'evaluation_datasets'
  | 'forum_threads'
  | 'help_centers'
  | 'knowledge_bases';

/**
 * Carimbo da linha filha: o workspace é o do registro pai, lido do banco. Usar o
 * workspace ativo gravaria o filho em outro inquilino quando a pessoa participa de dois.
 */
export async function carimboDoPai(tabela: TabelaPai, id: string): Promise<CarimboDoInquilino> {
  const { data, error } = await fromTable(tabela)
    .select('workspace_id')
    .eq('id', id)
    .maybeSingle<{ workspace_id: string | null }>();
  if (error) throw error;
  if (!data) throw new Error('O registro de origem não existe ou você não tem acesso a ele.');
  return carimboDoInquilino(data.workspace_id);
}
