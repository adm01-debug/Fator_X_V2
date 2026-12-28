/**
 * O agente pedido na execução: identidade, modelo, skills e política de ferramentas.
 *
 * Antes o runtime recebia `agent_id` só para carimbar a trace: quem respondia era sempre o ReAct
 * genérico, e a política gravada no construtor de agentes (`tool_policies`) não tinha leitor.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { configDoAgente } from '../_shared/agentConfig.ts';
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
  /** `null` = nunca configurado: valem só os limites do próprio runtime. */
  sandbox: SandboxDoAgente | null;
}

export interface FerramentaBloqueada {
  name: string;
  reason: 'not_allowed' | 'requires_approval' | 'sandbox';
}

/** O que a aba Sandbox do agente grava em `agent_sandbox_configs.config` e vale para este runtime. */
export interface SandboxDoAgente {
  rede: boolean;
  dominios: string[];
  tempoMs: number | null;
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
  const prompt = texto(configDoAgente(agente.config).system_prompt);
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
  supabase: SupabaseClient,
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
  const { data: sandbox, error: erroSandbox } = await supabase
    .from('agent_sandbox_configs')
    .select('config')
    .eq('agent_id', agente.id)
    .maybeSingle();
  // Mesmo motivo da política: seguir sem ler liberaria a rede que o administrador fechou.
  if (erroSandbox) throw new Error(`sandbox do agente ilegível: ${erroSandbox.message}`);

  return {
    id: agente.id,
    workspaceId: agente.workspace_id,
    model: texto(agente.model) || null,
    instrucoes: appendSkillsToPrompt(
      montarInstrucoes(agente),
      await loadAgentSkills(supabase, agente.id),
    ),
    politicas: (politicas ?? []) as PoliticaDeFerramenta[],
    sandbox: lerSandbox((sandbox as { config?: unknown } | null)?.config),
  };
}

export function lerSandbox(bruto: unknown): SandboxDoAgente | null {
  if (!bruto || typeof bruto !== 'object') return null;
  const { networkEnabled, allowedDomains, timeoutSeconds } = bruto as Record<string, unknown>;
  const segundos = Number(timeoutSeconds);
  return {
    // Padrão da tela (`DEFAULT_CONFIG`): rede fechada.
    rede: networkEnabled === true,
    dominios: (Array.isArray(allowedDomains) ? allowedDomains : [])
      .map((d) => texto(d).toLowerCase())
      .filter(Boolean),
    tempoMs: Number.isFinite(segundos) && segundos > 0 ? segundos * 1000 : null,
  };
}

/** Ferramentas que saem para a internet: endereço fixo, ou o parâmetro que traz a URL. */
const SAIDA_DE_REDE: Record<string, { host: string } | { parametro: string }> = {
  web_search: { host: 'duckduckgo.com' },
  analyze_image: { parametro: 'image_url' },
  transcribe_audio: { parametro: 'audio_url' },
  generate_mockup: { parametro: 'product_image_url' },
  extract_document: { parametro: 'image_url' },
};

const dominioPermitido = (host: string, dominios: string[]): boolean =>
  dominios.length === 0 || dominios.some((d) => host === d || host.endsWith(`.${d}`));

function hostDaUrl(url: unknown): string {
  try {
    return new URL(texto(url)).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/**
 * GUARD: limites da aba Sandbox. Rede fechada tira as ferramentas que saem para a internet; lista de
 * domínios restringe para onde elas vão; o tempo limite vale por chamada de ferramenta. CPU, memória,
 * disco e linguagem são do executor de código (`code-interpreter-execute`), que este runtime não usa.
 */
export function aplicarSandbox<T extends FerramentaExecutavel>(
  ferramentas: T[],
  sandbox: SandboxDoAgente | null,
): { permitidas: T[]; bloqueadas: FerramentaBloqueada[] } {
  if (!sandbox) return { permitidas: ferramentas, bloqueadas: [] };
  const permitidas: T[] = [];
  const bloqueadas: FerramentaBloqueada[] = [];
  for (const ferramenta of ferramentas) {
    const saida = SAIDA_DE_REDE[ferramenta.name];
    const fechada =
      !!saida &&
      (!sandbox.rede || ('host' in saida && !dominioPermitido(saida.host, sandbox.dominios)));
    if (fechada) {
      bloqueadas.push({ name: ferramenta.name, reason: 'sandbox' });
      continue;
    }
    permitidas.push({
      ...ferramenta,
      execute: (params, contexto) => {
        if (saida && 'parametro' in saida) {
          const host = hostDaUrl(params[saida.parametro]);
          if (!dominioPermitido(host, sandbox.dominios)) {
            return Promise.reject(new Error(`domínio fora da lista do sandbox: ${host || '?'}`));
          }
        }
        return comPrazo(ferramenta.execute(params, contexto), sandbox.tempoMs);
      },
    });
  }
  return { permitidas, bloqueadas };
}

function comPrazo(trabalho: Promise<string>, prazoMs: number | null): Promise<string> {
  if (prazoMs === null) return trabalho;
  let timer: ReturnType<typeof setTimeout>;
  const estouro = new Promise<string>((_, recusar) => {
    timer = setTimeout(
      () => recusar(new Error(`tempo limite do sandbox (${prazoMs / 1000} s)`)),
      prazoMs,
    );
  });
  return Promise.race([trabalho, estouro]).finally(() => clearTimeout(timer));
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
