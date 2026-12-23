/**
 * agentInvoke — cliente tipado da porta única de agentes (`agent-invoke`).
 *
 * Qualquer sistema do ecossistema chama esta função em vez de falar com
 * provedor de LLM. Ela resolve o JWT do colaborador, manda o contrato da porta
 * e devolve a resposta já normalizada.
 *
 * Do lado servidor (outro sistema, sem sessão de navegador) passe
 * `{ apiKey }`: o `x-api-key` é emitido no Fator X e preso a um workspace.
 * O JWT do colaborador continua obrigatório — a porta não fala em nome de
 * ninguém.
 *
 * Contrato publicado: ESPEC-CREDITOS-E-AGENTES-POR-CARGO §6.
 */
import { supabase } from '@/integrations/supabase/client';
import { buildEdgeUrl } from '@/lib/edgeUrl';

export type ContextoAgente = Record<string, string | number | boolean | null>;

export interface AgentInvokeRequest {
  /** id (uuid) ou nome do agente, como cadastrado no Fator X. */
  agente: string;
  /** slug do sistema que está pedindo, ex.: "zapp-web". */
  sistema_origem: string;
  mensagem: string;
  contexto?: ContextoAgente;
  /** E-mail do colaborador; se omitido, usa o do usuário logado. */
  colaborador?: string;
}

export interface AgentInvokeResult {
  ok: true;
  id_execucao: string;
  agente: { id: string; nome: string };
  resposta: string;
  sugestoes: string[];
  acoes_propostas: string[];
  capacidades: { ferramentas: boolean };
  custo: { usd: number; tokens: number | null };
  modelo: string | null;
  provedor: string | null;
  latencia_ms: number | null;
}

export class AgentInvokeError extends Error {
  readonly codigo: string;
  readonly status: number;
  constructor(codigo: string, status: number, detalhe?: string) {
    super(detalhe ? `${codigo}: ${detalhe}` : codigo);
    this.name = 'AgentInvokeError';
    this.codigo = codigo;
    this.status = status;
  }
}

export async function invokeAgente(
  pedido: AgentInvokeRequest,
  opcoes: { apiKey?: string } = {},
): Promise<AgentInvokeResult> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const token = session?.access_token;

  const colaborador = pedido.colaborador ?? session?.user?.email;
  if (!token || !colaborador) {
    throw new AgentInvokeError(
      'sem_sessao',
      401,
      'é preciso estar logado para falar com um agente',
    );
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
  if (opcoes.apiKey) headers['x-api-key'] = opcoes.apiKey;

  const resp = await fetch(buildEdgeUrl('agent-invoke'), {
    method: 'POST',
    headers,
    body: JSON.stringify({
      agente: pedido.agente,
      colaborador,
      sistema_origem: pedido.sistema_origem,
      mensagem: pedido.mensagem,
      ...(pedido.contexto ? { contexto: pedido.contexto } : {}),
    }),
  });

  const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok || payload.ok !== true) {
    throw new AgentInvokeError(
      typeof payload.error === 'string' ? payload.error : 'falha_na_porta',
      resp.status,
      typeof payload.detalhe === 'string' ? payload.detalhe : undefined,
    );
  }

  const resultado = payload as unknown as AgentInvokeResult;
  return {
    ...resultado,
    sugestoes: Array.isArray(resultado.sugestoes) ? resultado.sugestoes : [],
    acoes_propostas: Array.isArray(resultado.acoes_propostas) ? resultado.acoes_propostas : [],
  };
}
