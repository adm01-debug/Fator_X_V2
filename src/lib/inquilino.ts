import { supabase } from '@/integrations/supabase/client';
import { getWorkspaceId } from '@/lib/agentService';

export interface CarimboDoInquilino {
  workspace_id: string;
  user_id: string;
}

/**
 * Par que as policies de INSERT exigem: `workspace_id` do workspace ativo e `user_id` de quem
 * grava. Sem ele a RLS recusa a linha, e com `user_id` de fora só o admin do workspace grava.
 *
 * Quem já sabe o workspace (registro filho de um agente, por exemplo) passa o do registro pai:
 * a linha tem de nascer no mesmo inquilino do pai, não no que está selecionado na tela.
 */
export async function carimboDoInquilino(
  workspaceDoPai?: string | null,
): Promise<CarimboDoInquilino> {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error('Sessão expirada. Entre de novo para salvar.');
  return {
    workspace_id: workspaceDoPai ?? (await getWorkspaceId()),
    user_id: data.user.id,
  };
}
