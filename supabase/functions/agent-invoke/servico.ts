import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { configDoAgente } from '../_shared/agentConfig.ts';
import { chamarGatewayComoServico } from '../_shared/gatewayServico.ts';
import { montarMensagens, PUBLIC_STATUSES } from './contrato.ts';

export type RespostaDoAgente =
  { ok: true; resposta: string } | { ok: false; status: number; erro: string };

/**
 * Pergunta a um agente sem usuário logado (agendamento, sistema com chave de API), com o prompt, as
 * regras fixas e a base de conhecimento dele. Responde em texto: ferramentas dependem do
 * `smolagent-runtime`, que exige a sessão de uma pessoa.
 *
 * GUARD: `workspaceId` é o do registro dono do trabalho (agendamento ou chave), nunca o do corpo do
 * pedido; o agente só é lido dentro dele.
 */
export async function perguntarAoAgente(
  admin: SupabaseClient,
  p: {
    agentId: string;
    workspaceId: string;
    caller: string;
    mensagem: string;
    /** Em nome de quem roda; o gateway recusa se a pessoa já não participa do workspace. */
    onBehalfOf?: string | null;
    /** Porta aberta a outros sistemas só atende agente publicado. */
    soPublicado?: boolean;
    /** Mensagens anteriores da conversa, da mais antiga para a mais nova. */
    historico?: Array<{ role: 'user' | 'assistant'; content: string }>;
    /** Sessão em que o gateway registra a troca. */
    sessaoId?: string;
  },
): Promise<RespostaDoAgente> {
  const { data: agente, error } = await admin
    .from('agents')
    .select('id, name, status, model, config')
    .eq('id', p.agentId)
    .eq('workspace_id', p.workspaceId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!agente) return { ok: false, status: 404, erro: 'Agente não encontrado neste workspace' };
  if (p.soPublicado && !PUBLIC_STATUSES.has(String(agente.status))) {
    return { ok: false, status: 403, erro: 'O agente não está publicado' };
  }

  const { data: linhas, error: erroBase } = await admin.rpc('agent_knowledge_context', {
    p_agente: agente.id,
    p_consulta: p.mensagem,
  });
  if (erroBase) console.error(`[${p.caller}] agent_knowledge_context`, erroBase.message);
  const base = (Array.isArray(linhas) ? linhas[0] : null) as {
    contexto?: string;
    regras_fixas?: string[] | null;
  } | null;

  const mensagens = (sistema: string) => {
    const montadas = montarMensagens({
      systemPrompt: sistema,
      sistemaOrigem: p.caller,
      contextoTexto: '',
      mensagem: p.mensagem,
      regrasFixas: base?.regras_fixas ?? [],
      conhecimento: base?.contexto ?? '',
    });
    // A pergunta de agora é a última; a conversa entra entre as instruções e ela.
    return [...montadas.slice(0, -1), ...(p.historico ?? []), ...montadas.slice(-1)];
  };

  const config = configDoAgente(agente.config);
  const prompt = typeof config.system_prompt === 'string' ? config.system_prompt.trim() : '';
  const lido = await lerDoGateway(
    await chamarGatewayComoServico({
      workspaceId: p.workspaceId,
      caller: p.caller,
      onBehalfOf: p.onBehalfOf,
      corpo: {
        model: String(
          (typeof config.model === 'string' && config.model) || agente.model || 'gpt-4o',
        ),
        messages: mensagens(prompt || `Você é ${agente.name}, agente de IA da Promo Brindes.`),
        ...(p.sessaoId && { session_id: p.sessaoId }),
        agent_id: agente.id,
        temperature: 0.3,
        max_tokens: 2048,
      },
      timeoutMs: 90_000,
    }),
  );
  return lido.ok ? lido : { ...lido, erro: `${agente.name}: ${lido.erro}` };
}

/** Texto da resposta do `llm-gateway`, ou o motivo de não haver resposta. */
export async function lerDoGateway(resp: Response): Promise<RespostaDoAgente> {
  if (!resp.ok) {
    await resp.body?.cancel();
    const erro =
      resp.status === 402
        ? 'orçamento de IA do workspace esgotado'
        : resp.status === 403
          ? 'chamada recusada pelas regras de acesso ou de segurança'
          : `o modelo não respondeu (${resp.status})`;
    return { ok: false, status: resp.status, erro };
  }
  const { content } = (await resp.json()) as { content?: unknown };
  return typeof content === 'string' && content.trim()
    ? { ok: true, resposta: content.trim() }
    : { ok: false, status: 502, erro: 'o modelo devolveu resposta vazia' };
}
