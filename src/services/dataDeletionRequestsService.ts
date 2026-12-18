/**
 * Histórico de solicitações de exclusão de dado pessoal
 * (`data_deletion_requests`) — tabela declarada no schema que nenhuma página lia
 * (medido em 17/12/2026).
 *
 * `/lgpd` deixava pedir a exclusão (Art. 18 da LGPD) e não mostrava o que
 * aconteceu com o pedido. Em obrigação legal, pedido sem comprovante de
 * execução não serve: é preciso ver status, quantos itens saíram e o erro,
 * quando houve.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import {
  classificarErro,
  type DisponibilidadeObjeto,
} from '@/lib/postgrestAvailability';

export const PAGINA = 50;

export interface SolicitacaoExclusao {
  id: string;
  scope: string;
  status: string;
  items_deleted: number | null;
  error: string | null;
  reason: string | null;
  requested_at: string | null;
  completed_at: string | null;
  created_at: string | null;
}

export interface LeituraSolicitacoes {
  objeto: string;
  disponibilidade: DisponibilidadeObjeto;
  linhas: SolicitacaoExclusao[];
}

export async function listarSolicitacoesExclusao(
  workspaceId: string,
): Promise<LeituraSolicitacoes> {
  const objeto = 'data_deletion_requests';
  const { data, error } = await supabaseExternal
    .from(objeto)
    .select(
      'id, scope, status, items_deleted, error, reason, requested_at, completed_at, created_at',
    )
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false })
    .limit(PAGINA);

  const disponibilidade = classificarErro(error);
  if (disponibilidade === null) throw error;
  if (disponibilidade !== 'ok') return { objeto, disponibilidade, linhas: [] };
  return { objeto, disponibilidade: 'ok', linhas: (data ?? []) as SolicitacaoExclusao[] };
}

/** Situação de um pedido, para a tela colorir sem repetir regra. */
export type SituacaoExclusao = 'concluida' | 'falhou' | 'em_andamento';

export function situacaoExclusao(s: SolicitacaoExclusao): SituacaoExclusao {
  const status = (s.status ?? '').toLowerCase();
  if (s.error || status === 'failed' || status === 'error') return 'falhou';
  if (s.completed_at || status === 'completed' || status === 'done') return 'concluida';
  return 'em_andamento';
}

/**
 * Pedido em aberto há mais tempo que o prazo, em dias. A LGPD trata o prazo de
 * resposta no Art. 19; o número vem da política do workspace, então a tela só
 * destaca o atraso e não decide o prazo.
 */
export function diasEmAberto(s: SolicitacaoExclusao, agora = new Date()): number | null {
  if (situacaoExclusao(s) !== 'em_andamento') return null;
  const inicio = s.requested_at ?? s.created_at;
  if (!inicio) return null;
  const ms = agora.getTime() - new Date(inicio).getTime();
  if (Number.isNaN(ms) || ms < 0) return null;
  return Math.floor(ms / 86_400_000);
}
