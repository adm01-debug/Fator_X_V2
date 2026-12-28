/**
 * canaryService — leitura real das versoes publicadas de um agente e
 * promocao/rollback entre elas.
 *
 * A tela `/canary` mostrava duas versoes fixas (v3.2.1 / v3.3.0-rc1) e botoes
 * que so davam toast. Os numeros agora vem de `agent_traces` (uma linha por chamada
 * ao modelo, gravada pelo `llm-gateway` com `metadata.version`) e a decisao de
 * promover/voltar grava em `agent_versions` e
 * `agents`, que sao as tabelas que o runtime le.
 */
import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { activeFreezeWindow } from '@/services/changeManagementService';
import type { VersaoPublicada } from '@/lib/canary/criterios';

const JANELA_PADRAO_HORAS = 24;
// `agent.invoke` fica de fora: a mesma execucao ja entra pelo `llm_call` do gateway.
const EVENTOS_DE_EXECUCAO = [
  'agent_response',
  'llm_call',
  'llm_call_stream',
  'guardrail_block',
  'injection_block',
  'provider_not_configured',
];
const EVENTOS_DE_FALHA = new Set(['guardrail_block', 'injection_block', 'provider_not_configured']);
const MAX_VERSOES = 12;
const MAX_TRACES_POR_JANELA = 5000;

interface TraceLinha {
  created_at: string | null;
  latency_ms: number | null;
  level: string | null;
  event: string | null;
  metadata: unknown;
}

interface VersaoLinha {
  version: number | null;
  environment: string | null;
  promoted_at: string | null;
  created_at: string | null;
}

function percentil(ordenados: number[], p: number): number {
  if (ordenados.length === 0) return 0;
  const indice = Math.min(
    ordenados.length - 1,
    Math.max(0, Math.ceil((p / 100) * ordenados.length) - 1),
  );
  return ordenados[indice];
}

function extrairVersao(metadata: unknown): number | null {
  if (!metadata || typeof metadata !== 'object') return null;
  const bruto = (metadata as Record<string, unknown>).version;
  if (typeof bruto === 'number' && Number.isFinite(bruto)) return bruto;
  if (typeof bruto === 'string') {
    const limpo = Number(bruto.replace(/^v/i, ''));
    return Number.isFinite(limpo) ? limpo : null;
  }
  return null;
}

function extrairCsat(metadata: unknown): number | null {
  if (!metadata || typeof metadata !== 'object') return null;
  const bruto = (metadata as Record<string, unknown>).csat;
  if (typeof bruto === 'number' && Number.isFinite(bruto)) return bruto;
  if (typeof bruto === 'string') {
    const limpo = Number(bruto);
    return Number.isFinite(limpo) ? limpo : null;
  }
  return null;
}

/** Linhas de `agent_versions` do agente, mais recentes primeiro. */
export async function listarVersoes(agentId: string): Promise<VersaoLinha[]> {
  const { data, error } = await supabaseExternal
    .from('agent_versions')
    .select('version, environment, promoted_at, created_at')
    .eq('agent_id', agentId)
    .order('version', { ascending: false })
    .limit(MAX_VERSOES);
  if (error) throw error;
  return (data ?? []) as VersaoLinha[];
}

/**
 * Metricas reais por versao na janela informada. Traces sem `metadata.version`
 * sao contabilizados em `semVersao` para a tela avisar em vez de esconder.
 */
export async function metricasPorVersao(
  agentId: string,
  janelaHoras = JANELA_PADRAO_HORAS,
): Promise<{ versoes: VersaoPublicada[]; totalTraces: number; semVersao: number }> {
  const desde = new Date(Date.now() - janelaHoras * 3600_000).toISOString();
  // `recordTrace` do llm-gateway grava os eventos abaixo; qualquer um deles conta
  // como uma tentativa do agente naquela versao. Erro = guardrail bloqueou,
  // provider fora do ar ou chamada marcada como error.
  const [versoes, tracesRes] = await Promise.all([
    listarVersoes(agentId),
    supabaseExternal
      .from('agent_traces')
      .select('created_at, latency_ms, level, event, metadata')
      .eq('agent_id', agentId)
      .in('event', EVENTOS_DE_EXECUCAO)
      .gte('created_at', desde)
      .order('created_at', { ascending: false })
      .limit(MAX_TRACES_POR_JANELA),
  ]);
  if (tracesRes.error) throw tracesRes.error;
  const traces = (tracesRes.data ?? []) as TraceLinha[];

  const acumulado = new Map<
    number,
    { total: number; erros: number; latencias: number[]; csatSoma: number; csatQtd: number }
  >();
  let semVersao = 0;
  for (const t of traces) {
    const versao = extrairVersao(t.metadata);
    if (versao === null) {
      semVersao += 1;
      continue;
    }
    const alvo = acumulado.get(versao) ?? {
      total: 0,
      erros: 0,
      latencias: [],
      csatSoma: 0,
      csatQtd: 0,
    };
    alvo.total += 1;
    if (
      t.level === 'error' ||
      (t.level === 'warning' && EVENTOS_DE_FALHA.has(String(t.event ?? '')))
    ) {
      alvo.erros += 1;
    }
    if (typeof t.latency_ms === 'number' && t.latency_ms >= 0) alvo.latencias.push(t.latency_ms);
    const csat = extrairCsat(t.metadata);
    if (csat !== null) {
      alvo.csatSoma += csat;
      alvo.csatQtd += 1;
    }
    acumulado.set(versao, alvo);
  }

  const numeros = new Set<number>([
    ...versoes.map((v) => v.version).filter((v): v is number => typeof v === 'number'),
    ...acumulado.keys(),
  ]);

  const resultado: VersaoPublicada[] = [...numeros]
    .sort((a, b) => b - a)
    .map((version) => {
      const linha = versoes.find((v) => v.version === version);
      const dados = acumulado.get(version);
      const latencias = (dados?.latencias ?? []).sort((a, b) => a - b);
      return {
        version,
        environment: linha?.environment ?? null,
        promoted_at: linha?.promoted_at ?? null,
        created_at: linha?.created_at ?? new Date(0).toISOString(),
        total: dados?.total ?? 0,
        erros: dados?.erros ?? 0,
        p95_ms: latencias.length ? percentil(latencias, 95) : null,
        csat: dados && dados.csatQtd > 0 ? dados.csatSoma / dados.csatQtd : null,
      };
    });

  return { versoes: resultado, totalTraces: traces.length, semVersao };
}

/** Usuario logado — base da coorte estavel do canary. */
export async function usuarioAtual(): Promise<{ id: string | null; workspaceId: string | null }> {
  const { data } = await supabase.auth.getUser();
  const id = data.user?.id ?? null;
  const workspaceId = (data.user?.user_metadata?.workspace_id as string | undefined) ?? null;
  return { id, workspaceId };
}

/** Marca a versao como a estavel do historico. `false` = nenhuma linha foi gravada. */
async function marcarPromovida(agentId: string, version: number): Promise<boolean> {
  const { data, error } = await supabaseExternal
    .from('agent_versions')
    .update({ environment: 'production', promoted_at: new Date().toISOString() })
    .eq('agent_id', agentId)
    .eq('version', version)
    .select('version');
  if (error) throw error;
  return (data ?? []).length > 0;
}

/** Percentual gravado em `agents.config.canary.traffic`; `null` = nunca foi definido. */
export async function lerTrafegoCanary(agentId: string): Promise<number | null> {
  const { data, error } = await supabaseExternal
    .from('agents')
    .select('config')
    .eq('id', agentId)
    .maybeSingle();
  if (error) throw error;
  const config = (data?.config ?? {}) as { canary?: { traffic?: unknown } };
  const traffic = config.canary?.traffic;
  return typeof traffic === 'number' ? traffic : null;
}

/**
 * Trafego escolhido pela coorte: a versao estavel e a "no ar" para todos, a
 * canary so para a fatia sorteada. O percentual fica em `agents.config.canary`,
 * que e o mesmo documento lido por `getAgentConfig`.
 */
export async function definirTrafegoCanary(agentId: string, percentual: number): Promise<void> {
  const alvo = Math.max(0, Math.min(100, Math.round(percentual)));
  const { data, error } = await supabaseExternal
    .from('agents')
    .select('config')
    .eq('id', agentId)
    .single();
  if (error) throw error;
  const config = ((data?.config as Record<string, unknown> | null) ?? {}) as Record<
    string,
    unknown
  >;
  const canaryAtual = (config.canary as Record<string, unknown> | undefined) ?? {};
  const { error: upErr } = await supabaseExternal
    .from('agents')
    .update({ config: { ...config, canary: { ...canaryAtual, traffic: alvo } } })
    .eq('id', agentId);
  if (upErr) throw upErr;
}

/**
 * Promove a canary: ela vira a versao "no ar" do agente e recebe `promoted_at`.
 * O trafego volta para 100% na nova estavel.
 * Janela de freeze ativa no workspace do agente barra a promocao (o rollback segue livre).
 */
export async function promoverVersao(agentId: string, version: number): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('agents')
    .select('config, workspace_id')
    .eq('id', agentId)
    .single();
  if (error) throw error;
  const workspaceId = data?.workspace_id as string | null | undefined;
  const freeze = workspaceId ? await activeFreezeWindow(workspaceId) : null;
  if (freeze) {
    const ate = new Date(freeze.ends_at).toLocaleString('pt-BR');
    throw new Error(`Promoção bloqueada: janela de freeze ativa até ${ate}.`);
  }

  if (!(await marcarPromovida(agentId, version))) {
    throw new Error(`v${version} não tem registro no histórico ou você não pode alterá-la`);
  }

  const config = ((data?.config as Record<string, unknown> | null) ?? {}) as Record<
    string,
    unknown
  >;
  const canaryAtual = (config.canary as Record<string, unknown> | undefined) ?? {};
  const { data: alterado, error: upErr } = await supabaseExternal
    .from('agents')
    .update({
      version,
      status: 'production',
      config: { ...config, canary: { ...canaryAtual, traffic: 100, promoted_version: version } },
    })
    .eq('id', agentId)
    .select('id');
  if (upErr) throw upErr;
  if (!alterado?.length) throw new Error('Sem permissão para alterar a versão no ar deste agente');
}

/**
 * Rollback: a canary sai do ar (trafico 0) e a estavel passa a receber tudo.
 * A canary NAO e apagada — vira `staging` e continua no historico de versoes.
 */
export async function reverterParaVersao(agentId: string, version: number): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('agents')
    .select('config')
    .eq('id', agentId)
    .single();
  if (error) throw error;
  const config = ((data?.config as Record<string, unknown> | null) ?? {}) as Record<
    string,
    unknown
  >;
  const canaryAtual = (config.canary as Record<string, unknown> | undefined) ?? {};
  const { data: alterado, error: upErr } = await supabaseExternal
    .from('agents')
    .update({
      version,
      config: {
        ...config,
        canary: { ...canaryAtual, traffic: 0, rolled_back_at: new Date().toISOString() },
      },
    })
    .eq('id', agentId)
    .select('id');
  if (upErr) throw upErr;
  if (!alterado?.length) throw new Error('Sem permissão para alterar a versão no ar deste agente');

  // Depois do agente, que e o que o runtime le: o trafego volta mesmo se o historico falhar.
  if (!(await marcarPromovida(agentId, version))) {
    throw new Error(
      `O tráfego já voltou para v${version}, mas o histórico não foi atualizado e a tela pode mostrar outra versão como estável`,
    );
  }
}

/** Agentes que o usuario pode colocar em canary. */
export async function listarAgentes(): Promise<
  Array<{ id: string; name: string; version: number | null; status: string | null }>
> {
  const { data, error } = await supabaseExternal
    .from('agents')
    .select('id, name, version, status')
    .eq('is_template', false)
    .order('updated_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []).map((a) => ({
    id: a.id as string,
    name: (a.name as string) ?? 'Agente sem nome',
    version: (a.version as number | null) ?? null,
    status: (a.status as string | null) ?? null,
  }));
}
