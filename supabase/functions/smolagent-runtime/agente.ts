/**
 * O agente pedido na execução: identidade, modelo, skills e política de ferramentas.
 *
 * Antes o runtime recebia `agent_id` só para carimbar a trace: quem respondia era sempre o ReAct
 * genérico, e a política gravada no construtor de agentes (`tool_policies`) não tinha leitor.
 */
import { appendSkillsToPrompt, loadAgentSkills } from '../_shared/skills.ts';

/** O mínimo de `AgentTool` que a política precisa. */
export interface FerramentaExecutavel {
  name: string;
  execute: (params: Record<string, unknown>, context: never) => Promise<string>;
}

export interface PoliticaDeFerramenta {
  is_allowed: boolean | null;
  max_calls_per_run: number | null;
  requires_approval: boolean | null;
  config: { name?: unknown } | null;
}

export interface AgenteDaExecucao {
  id: string;
  workspaceId: string | null;
  model: string | null;
  instrucoes: string;
  politicas: PoliticaDeFerramenta[];
}

export interface FerramentaBloqueada {
  name: string;
  reason: 'not_allowed' | 'requires_approval';
}

interface LinhaDeAgente {
  id: string;
  name: string | null;
  mission: string | null;
  model: string | null;
  workspace_id: string | null;
  config: Record<string, unknown> | null;
}

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** `system_prompt` do agente; sem ele, a mesma identidade que o `agent-invoke` monta, com a missão. */
export function montarInstrucoes(
  agente: Pick<LinhaDeAgente, 'name' | 'mission' | 'config'>,
): string {
  const prompt = texto(agente.config?.system_prompt);
  if (prompt) return prompt;
  const missao = texto(agente.mission);
  const nome = `Você é ${texto(agente.name) || 'um agente'}, agente de IA da Promo Brindes.`;
  return missao ? `${nome}\n\nMissão: ${missao}` : nome;
}

/**
 * Carrega o agente com o cliente do usuário: a RLS decide se ele pode usá-lo. `null` = não existe
 * ou não é do alcance dele. Falha ao ler a política derruba a execução, porque rodar sem ela
 * liberaria ferramenta que o dono do agente proibiu.
 */
export async function carregarAgente(
  // deno-lint-ignore no-explicit-any -- cliente Supabase tipado dinamicamente na borda.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  agentId: string,
): Promise<AgenteDaExecucao | null> {
  const { data, error } = await supabase
    .from('agents')
    .select('id, name, mission, model, config, workspace_id')
    .eq('id', agentId)
    .maybeSingle();
  if (error || !data) return null;
  const agente = data as LinhaDeAgente;

  const { data: politicas, error: erroPoliticas } = await supabase
    .from('tool_policies')
    .select('is_allowed, max_calls_per_run, requires_approval, config')
    .eq('agent_id', agente.id);
  if (erroPoliticas) {
    throw new Error(`política de ferramentas ilegível: ${erroPoliticas.message}`);
  }

  return {
    id: agente.id,
    workspaceId: agente.workspace_id,
    model: texto(agente.model) || null,
    instrucoes: appendSkillsToPrompt(
      montarInstrucoes(agente),
      await loadAgentSkills(supabase, agente.id),
    ),
    politicas: (politicas ?? []) as PoliticaDeFerramenta[],
  };
}

/** O construtor deixa o nome livre: `Web Search`, `web-search` e `web_search` são a mesma. */
const normalizar = (nome: unknown): string =>
  texto(nome)
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

/**
 * GUARD: política de ferramentas do agente, aplicada ao que ele recebe para executar.
 *
 * - `is_allowed = false`: a ferramenta não é oferecida nem executada.
 * - `requires_approval`: este runtime não tem quem aprove no meio da execução, então a ferramenta
 *   fica bloqueada e a resposta diz por quê. Executar sem aprovação seria ignorar a regra.
 * - `max_calls_per_run`: passou do teto, a chamada falha e o agente segue com o que já tem.
 *
 * Ferramenta sem política gravada continua disponível. O contador vale para esta lista: monte uma
 * por execução.
 */
export function aplicarPoliticas<T extends FerramentaExecutavel>(
  ferramentas: T[],
  politicas: PoliticaDeFerramenta[],
): { permitidas: T[]; bloqueadas: FerramentaBloqueada[] } {
  const porNome = new Map(politicas.map((p) => [normalizar(p.config?.name), p]));
  const permitidas: T[] = [];
  const bloqueadas: FerramentaBloqueada[] = [];
  for (const ferramenta of ferramentas) {
    const politica = porNome.get(normalizar(ferramenta.name));
    if (politica?.is_allowed === false) {
      bloqueadas.push({ name: ferramenta.name, reason: 'not_allowed' });
      continue;
    }
    if (politica?.requires_approval) {
      bloqueadas.push({ name: ferramenta.name, reason: 'requires_approval' });
      continue;
    }
    const teto = politica?.max_calls_per_run;
    if (typeof teto !== 'number') {
      permitidas.push(ferramenta);
      continue;
    }
    let chamadas = 0;
    permitidas.push({
      ...ferramenta,
      execute: (params, contexto) => {
        if (chamadas >= teto) {
          return Promise.reject(new Error(`limite de ${teto} chamada(s) por execução atingido`));
        }
        chamadas++;
        return ferramenta.execute(params, contexto);
      },
    });
  }
  return { permitidas, bloqueadas };
}
