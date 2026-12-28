/**
 * Tarefas A2A: envio pela edge `a2a-server` e leitura do histórico que ela grava em
 * `agent_traces` (evento `a2a.task`, com dado pessoal já mascarado pela edge).
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { getWorkspaceId } from '@/lib/agentService';
import { invokeA2AServer } from '@/services/llmGatewayService';

/** Agentes por envio: cada um é uma chamada de IA, e a edge limita as chamadas por minuto. */
export const MAX_AGENTES_POR_TAREFA = 5;

interface ParteA2A {
  type?: string;
  text?: string;
}

interface TarefaA2ADaEdge {
  status?: string;
  message?: { parts?: ParteA2A[] };
  artifacts?: Array<{ parts?: ParteA2A[] }>;
}

export interface RespostaA2A {
  ok: boolean;
  texto: string;
}

export interface TarefaA2ASalva {
  id: string;
  criadaEm: string | null;
  agenteId: string | null;
  ok: boolean;
  pedido: string;
  resposta: string;
}

const textoDe = (partes: ParteA2A[] | undefined) =>
  (partes ?? [])
    .map((p) => p.text ?? '')
    .filter(Boolean)
    .join('\n');

const textoDosArtefatos = (tarefa: TarefaA2ADaEdge) =>
  (tarefa.artifacts ?? [])
    .map((a) => textoDe(a.parts))
    .filter(Boolean)
    .join('\n');

/** Sem `agenteId` quem responde é o assistente geral do servidor A2A. */
export async function enviarTarefaA2A(mensagem: string, agenteId?: string): Promise<RespostaA2A> {
  const { result } = (await invokeA2AServer({
    message: { parts: [{ type: 'text', text: mensagem }] },
    ...(agenteId ? { agent_id: agenteId } : {}),
  })) as { result?: TarefaA2ADaEdge };
  // A tarefa que falha volta com HTTP 200 e `result.status: 'failed'`.
  const ok = result?.status === 'completed';
  const texto = result ? textoDosArtefatos(result) : '';
  return { ok, texto: texto || (ok ? 'Sem texto na resposta.' : 'O servidor não concluiu a tarefa.') };
}

export async function listarTarefasA2A(limite = 20): Promise<TarefaA2ASalva[]> {
  const { data, error } = await supabaseExternal
    .from('agent_traces')
    .select('id, created_at, agent_id, output, metadata')
    .eq('event', 'a2a.task')
    .eq('workspace_id', await getWorkspaceId())
    .order('created_at', { ascending: false })
    .limit(limite);
  if (error) throw new Error(error.message);
  return (data ?? []).map((linha) => {
    const tarefa = (linha.output ?? {}) as TarefaA2ADaEdge;
    const meta = (linha.metadata ?? {}) as { agent_id?: string | null };
    return {
      id: linha.id,
      criadaEm: linha.created_at,
      agenteId: linha.agent_id ?? meta.agent_id ?? null,
      ok: tarefa.status === 'completed',
      pedido: textoDe(tarefa.message?.parts),
      resposta: textoDosArtefatos(tarefa),
    };
  });
}
