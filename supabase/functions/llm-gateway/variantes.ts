/**
 * Qual versão do agente atende esta chamada: experimento A/B de prompt ou canary.
 *
 * As telas `/ab-test` e `/canary` gravavam o percentual e ninguém o aplicava: toda chamada usava o
 * prompt que o chamador mandou. O sorteio fica no gateway porque é por onde todo chat passa.
 *
 * O gateway não monta o prompt do agente, recebe pronto. Então a troca é de trecho: onde a mensagem de
 * sistema contém o `system_prompt` atual do agente, entra o da versão sorteada; o resto (persona,
 * diretrizes, contexto) fica. Sem esse trecho não há o que trocar, e a chamada fica fora da medição em
 * vez de contar para uma versão que não rodou.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { configDoAgente } from '../_shared/agentConfig.ts';

export interface Mensagem {
  role: string;
  content: string;
}

export interface AgenteDaChamada {
  id: string;
  workspace_id: string | null;
  version: number | null;
  model: string | null;
  config: Record<string, unknown> | null;
}

export interface VersaoDoAgente {
  version: number | null;
  environment: string | null;
  promoted_at: string | null;
  created_at: string | null;
  model: string | null;
  system_prompt: string | null;
  config: Record<string, unknown> | null;
}

export interface Experimento {
  id: string;
  workspaceId: string | null;
  variante: 'a' | 'b';
  promptVersionId: string | null;
  chave: string;
}

export interface Variante {
  mensagens: Mensagem[];
  modelo: string;
  versao: number | null;
  experimento: Experimento | null;
}

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** FNV-1a de 32 bits. Igual a `hashEstavel` de `src/lib/canary/criterios.ts`: a tela mostra a faixa. */
export function hashEstavel(valor: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < valor.length; i += 1) {
    hash ^= valor.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/** Igual a `faixaDoUsuario` de `src/lib/canary/criterios.ts`: a pessoa fica sempre na mesma faixa. */
export function caiNoCanary(chave: string | null, percentual: number): boolean {
  const pct = Math.max(0, Math.min(100, Math.round(percentual)));
  if (pct <= 0) return false;
  if (pct >= 100) return true;
  return !!chave && hashEstavel(chave) % 100 < pct;
}

/** Igual a `separarVersoes` de `src/lib/canary/criterios.ts`: última promovida e a mais nova depois dela. */
export function separarVersoes(versoes: VersaoDoAgente[]): {
  estavel: VersaoDoAgente | null;
  canary: VersaoDoAgente | null;
} {
  const numero = (v: VersaoDoAgente) => v.version ?? 0;
  const data = (v: VersaoDoAgente) => v.promoted_at ?? v.created_at ?? '';
  const ordenadas = [...versoes].sort((a, b) => numero(b) - numero(a));
  const promovidas = ordenadas
    .filter((v) => v.environment === 'production' || v.promoted_at !== null)
    .sort((a, b) => data(b).localeCompare(data(a)));
  const estavel = promovidas[0] ?? ordenadas[1] ?? null;
  if (!estavel) return { estavel: null, canary: null };
  return { estavel, canary: ordenadas.find((v) => numero(v) > numero(estavel)) ?? null };
}

/** Troca o prompt do agente pelo da versão sorteada. `null` = o trecho não está nas mensagens. */
export function trocarPrompt(
  mensagens: Mensagem[],
  atual: string,
  novo: string,
): Mensagem[] | null {
  if (!atual || !novo) return null;
  if (!mensagens.some((m) => m.role === 'system' && m.content.includes(atual))) return null;
  if (atual === novo) return mensagens;
  return mensagens.map((m) =>
    // Função no `replace`: `$` no prompt não pode virar referência de captura.
    m.role === 'system' ? { ...m, content: m.content.replace(atual, () => novo) } : m,
  );
}

/** Agente da chamada, pela RLS de quem chama (ou pelo workspace, na chamada de serviço). */
export async function carregarAgenteDaChamada(
  supabase: SupabaseClient,
  agentId: string | undefined,
): Promise<AgenteDaChamada | null> {
  if (!agentId) return null;
  const { data, error } = await supabase
    .from('agents')
    .select('id, workspace_id, version, model, config')
    .eq('id', agentId)
    .maybeSingle();
  if (error) console.error('llm-gateway: agente da chamada não lido:', error.message);
  return data ? ({ ...data, config: configDoAgente(data.config) } as AgenteDaChamada) : null;
}

async function sortearExperimento(
  supabase: SupabaseClient,
  agente: AgenteDaChamada,
  chave: string,
): Promise<{ experimento: Experimento; prompt: string } | null> {
  const { data: exp } = await supabase
    .from('prompt_experiments')
    .select('id, workspace_id, variant_a_version_id, variant_b_version_id')
    .eq('agent_id', agente.id)
    .eq('status', 'running')
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!exp?.id) return null;
  const { data: sorteada, error } = await supabase.rpc('assign_variant', {
    p_experiment_id: exp.id,
    p_session_key: chave,
  });
  if (error || (sorteada !== 'a' && sorteada !== 'b')) return null;
  const promptVersionId: string | null =
    sorteada === 'a' ? exp.variant_a_version_id : exp.variant_b_version_id;
  if (!promptVersionId) return null;
  const { data: versao } = await supabase
    .from('prompt_versions')
    .select('content')
    .eq('id', promptVersionId)
    .eq('agent_id', agente.id)
    .maybeSingle();
  const prompt = texto(versao?.content);
  if (!prompt) return null;
  return {
    experimento: {
      id: exp.id,
      workspaceId: exp.workspace_id ?? null,
      variante: sorteada,
      promptVersionId,
      chave,
    },
    prompt,
  };
}

/**
 * Decide a versão e devolve as mensagens e o modelo dela. Experimento em andamento vence o canary.
 * Qualquer falha de leitura mantém a chamada como veio: sortear não pode derrubar o chat.
 */
export async function escolherVariante(
  supabase: SupabaseClient,
  agente: AgenteDaChamada | null,
  pedido: {
    mensagens: Mensagem[];
    modelo: string;
    usuario: string | null;
    sessao?: string;
    /** Quem chamou já dividiu o canary (ex.: `agent-invoke`): vale a versão dele, sem novo sorteio. */
    versaoEscolhida?: number;
  },
): Promise<Variante> {
  const comoVeio: Variante = {
    mensagens: pedido.mensagens,
    modelo: pedido.modelo,
    versao: pedido.versaoEscolhida ?? agente?.version ?? null,
    experimento: null,
  };
  if (!agente) return comoVeio;
  const atual = texto(agente.config?.system_prompt);
  if (!atual) return comoVeio;

  try {
    const chave = pedido.sessao ?? pedido.usuario;
    const sorteio = chave ? await sortearExperimento(supabase, agente, chave) : null;
    if (sorteio) {
      const mensagens = trocarPrompt(pedido.mensagens, atual, sorteio.prompt);
      return mensagens ? { ...comoVeio, mensagens, experimento: sorteio.experimento } : comoVeio;
    }

    const trafego = (agente.config?.canary as { traffic?: unknown } | undefined)?.traffic;
    if (typeof trafego !== 'number' || pedido.versaoEscolhida !== undefined) return comoVeio;
    const { data } = await supabase
      .from('agent_versions')
      .select('version, environment, promoted_at, created_at, model, system_prompt, config')
      .eq('agent_id', agente.id)
      .order('version', { ascending: false })
      .limit(12);
    const { estavel, canary } = separarVersoes((data ?? []) as VersaoDoAgente[]);
    const escolhida = canary && caiNoCanary(pedido.usuario, trafego) ? canary : estavel;
    if (!escolhida) return comoVeio;
    const prompt =
      texto(configDoAgente(escolhida.config).system_prompt) || texto(escolhida.system_prompt);
    const mensagens = trocarPrompt(pedido.mensagens, atual, prompt);
    if (!mensagens) return comoVeio;
    return {
      mensagens,
      // Só troca o modelo de quem pediu o do agente; escolha explícita de quem chama fica.
      modelo: pedido.modelo === agente.model ? escolhida.model || pedido.modelo : pedido.modelo,
      versao: escolhida.version,
      experimento: null,
    };
  } catch (e) {
    console.error('llm-gateway: sorteio de versão falhou:', e instanceof Error ? e.message : e);
    return comoVeio;
  }
}

/** Grava a execução no experimento. Custo desconhecido não entra: a coluna não aceita nulo. */
export async function registrarExecucaoDoExperimento(
  supabase: SupabaseClient,
  experimento: Experimento,
  execucao: {
    agentId?: string;
    userId: string | null;
    workspaceId?: string;
    latencyMs: number;
    costUsd: number | null;
    promptTokens: number;
    completionTokens: number;
    success: boolean;
    traceId?: string | null;
  },
): Promise<void> {
  if (execucao.costUsd === null) {
    console.warn(`experimento ${experimento.id}: execução sem custo conhecido, não registrada`);
    return;
  }
  const { error } = await supabase.from('prompt_experiment_runs').insert({
    experiment_id: experimento.id,
    variant: experimento.variante,
    prompt_version_id: experimento.promptVersionId,
    session_key: experimento.chave,
    agent_id: execucao.agentId ?? null,
    workspace_id: experimento.workspaceId ?? execucao.workspaceId ?? null,
    user_id: execucao.userId,
    latency_ms: Math.round(execucao.latencyMs),
    cost_cents: execucao.costUsd * 100,
    tokens_input: execucao.promptTokens,
    tokens_output: execucao.completionTokens,
    success: execucao.success,
    trace_id: execucao.traceId ?? null,
    origin: 'measured',
  });
  if (error) console.error('experimento: execução não registrada:', error.message);
}
