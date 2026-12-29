/**
 * Marcação de lidas do sino de notificações (D1-C04).
 *
 * Fica fora do componente para que a gravação seja verificável: o drawer só
 * monta a lista quando está aberto e o teste do efeito não precisa abrir o
 * painel nem esperar o realtime.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';

/**
 * Grava `acknowledged_at` nos traces exibidos. Ids de alerta levantam da
 * tabela `alerts` (prefixo `alert-`) e não existem em `agent_traces`.
 *
 * Devolve a mensagem de erro quando a gravação falha, `null` quando deu certo.
 */
export async function marcarAlertasComoLidos(ids: string[]): Promise<string | null> {
  const alvos = ids.filter((id) => !id.startsWith('alert-'));
  if (alvos.length === 0) return null;
  const { error } = await supabaseExternal
    .from('agent_traces')
    .update({ acknowledged_at: new Date().toISOString() })
    .in('id', alvos)
    .is('acknowledged_at', null);
  return error ? (error.message ?? 'falha desconhecida') : null;
}