/**
 * Liga um agente às bases de conhecimento e às regras fixas dele (`agents.knowledge_base_ids` e
 * `agents.regras_fixas`). A edge `agent-invoke` lê as duas a cada atendimento.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';

export interface BaseDoAgente {
  id: string;
  name: string;
  description: string | null;
  document_count: number | null;
  chunk_count: number | null;
  status: string | null;
}

export interface ConhecimentoDoAgente {
  knowledge_base_ids: string[];
  regras_fixas: string[];
}

/** Bases visíveis para o usuário (RLS por workspace_members). */
export async function listarBasesDoWorkspace(): Promise<BaseDoAgente[]> {
  const { data, error } = await supabaseExternal
    .from('knowledge_bases')
    .select('id, name, description, document_count, chunk_count, status')
    .order('name', { ascending: true })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as BaseDoAgente[];
}

export async function lerConhecimentoDoAgente(agentId: string): Promise<ConhecimentoDoAgente> {
  const { data, error } = await supabaseExternal
    .from('agents')
    .select('knowledge_base_ids, regras_fixas')
    .eq('id', agentId)
    .maybeSingle();
  if (error) throw error;
  return {
    knowledge_base_ids: (data?.knowledge_base_ids as string[] | null) ?? [],
    regras_fixas: (data?.regras_fixas as string[] | null) ?? [],
  };
}

/** Grava só a ligação — não toca em config, status nem no resto do agente. */
export async function salvarConhecimentoDoAgente(
  agentId: string,
  entrada: Partial<ConhecimentoDoAgente>,
): Promise<ConhecimentoDoAgente> {
  const patch: {
    knowledge_base_ids?: string[];
    regras_fixas?: string[];
  } = {};
  if (entrada.knowledge_base_ids !== undefined) {
    patch.knowledge_base_ids = Array.from(new Set(entrada.knowledge_base_ids));
  }
  if (entrada.regras_fixas !== undefined) {
    patch.regras_fixas = entrada.regras_fixas.map((r) => r.trim()).filter(Boolean);
  }
  if (Object.keys(patch).length === 0) return lerConhecimentoDoAgente(agentId);

  const { data, error } = await supabaseExternal
    .from('agents')
    .update(patch)
    .eq('id', agentId)
    .select('id');
  if (error) throw error;
  // Só o dono do agente passa na policy de UPDATE; para os demais o banco responde zero linhas.
  if (!data?.length) throw new Error('Só o dono do agente pode mudar o que ele sabe.');
  return lerConhecimentoDoAgente(agentId);
}

/** Quantos trechos o agente realmente conseguiria usar hoje. */
export async function simularContexto(
  agentId: string,
  consulta: string,
): Promise<{ bases_usadas: number; trechos: number; contexto: string }> {
  const { data, error } = await supabaseExternal.rpc('agent_knowledge_context', {
    p_agente: agentId,
    p_consulta: consulta,
    p_limite: 6,
  });
  if (error) throw error;
  const linha = (Array.isArray(data) ? data[0] : data) as
    { bases_usadas?: number; trechos?: number; contexto?: string } | undefined;
  return {
    bases_usadas: linha?.bases_usadas ?? 0,
    trechos: linha?.trechos ?? 0,
    contexto: linha?.contexto ?? '',
  };
}
