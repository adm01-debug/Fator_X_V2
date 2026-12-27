/**
 * Execução de cada tipo de nó do `workflow-engine-v2`.
 *
 * Conteúdo da PR #654 (paridade entre o editor e o motor). Regra única: nó que não executou lança
 * erro com o motivo; nunca devolve texto vazio como se tivesse concluído.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { deliverWebhook, fetchWithTimeout } from '../_shared/mod.ts';
import { segredoDoWebhook } from '../_shared/webhookSender.ts';
import { fetchPublic, UrlGuardError } from '../_shared/urlGuard.ts';
import { readPath } from '../_shared/safe-expression.ts';

type Json = Record<string, unknown>;

export interface No {
  id: string;
  type: string;
  label: string;
  config: Record<string, unknown>;
}

export interface Estado {
  _current_node: string;
  _history: string[];
  _iteration_count: Record<string, number>;
  _output: unknown;
  /** Laços abertos, do mais externo ao mais interno. */
  _loops?: string[];
  input: string;
  [chave: string]: unknown;
}

export interface Dependencias {
  supabaseUrl: string;
  anonKey: string;
  authHeader: string;
  workspaceId: string;
  userId: string;
  runId: string;
  /**
   * Roda outro workflow dentro desta execução. É chamada direta, e não uma segunda requisição: por
   * HTTP cada item de um lote gastaria a cota por minuto de quem executa.
   */
  rodarWorkflow: (id: string, entrada: string) => Promise<Json>;
  /** Cliente com a sessão de quem executa: a RLS vale para tudo que o nó grava. */
  supabase: SupabaseClient;
  /** Só para o orçamento, que o usuário não consegue consultar. */
  admin: SupabaseClient;
}

export interface ResultadoDoNo {
  saida: string;
  tokens?: number;
  custo?: number;
  /** Chaves a mais no estado do fluxo (`<id>_code`, `<id>_steps`). */
  extras?: Record<string, unknown>;
}

const PASSO_MS = 30_000;
const AGENTE_MS = 120_000;
const CONSELHO_MS = 180_000;
const ITENS_POR_LOTE = 500;

/** Preset "Respostas rápidas" de `src/stores/presets/oraclePresets.ts`. */
const MEMBROS_DO_ORACULO = [
  { model: 'google/gemini-1.5-flash', persona: 'Assistente Rápido' },
  { model: 'openai/gpt-4o-mini', persona: 'Analista' },
];

const texto = (valor: unknown): string =>
  typeof valor === 'string'
    ? valor
    : valor === undefined || valor === null
      ? ''
      : JSON.stringify(valor);

const campo = (cfg: Record<string, unknown>, nome: string): string => texto(cfg[nome]).trim();

const numero = (valor: unknown, padrao: number): number => {
  const n = Number(valor);
  return valor === undefined || valor === null || valor === '' || !Number.isFinite(n) ? padrao : n;
};

/** O que o nó recebe: a saída do anterior ou, no primeiro, a entrada da execução. */
export const entradaDoNo = (estado: Estado): string => texto(estado._output) || estado.input || '';

const aplicarModelo = (modelo: string, entrada: string): string =>
  modelo.replace(/\{\{\s*input\s*\}\}/g, () => entrada);

export function lerJson(valor: string): unknown {
  try {
    return JSON.parse(valor);
  } catch {
    return valor;
  }
}

/** Itens de uma lista: o próprio valor, ou o que estiver em `caminho` dentro dele. */
export function lerItens(estado: Estado, caminho: string): unknown[] {
  const valor = lerJson(entradaDoNo(estado));
  const achado = caminho ? readPath(caminho, valor) : valor;
  if (Array.isArray(achado)) return achado;
  return achado === undefined || achado === null || achado === '' ? [] : [achado];
}

/** Chama outra edge com a sessão de quem executa e devolve o corpo; resposta de erro vira exceção. */
async function chamarEdge(
  deps: Dependencias,
  nome: string,
  corpo: unknown,
  timeoutMs = PASSO_MS,
): Promise<Json> {
  const resp = await fetchWithTimeout(`${deps.supabaseUrl}/functions/v1/${nome}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: deps.authHeader,
      apikey: deps.anonKey,
    },
    body: JSON.stringify(corpo),
    timeoutMs,
  });
  const bruto = await resp.text();
  const lido = lerJson(bruto);
  const json = (
    lido && typeof lido === 'object' && !Array.isArray(lido) ? lido : { resultado: lido }
  ) as Json;
  if (!resp.ok) {
    throw new Error(
      `${nome} respondeu ${resp.status}: ${texto(json.message ?? json.error ?? bruto).slice(0, 300)}`,
    );
  }
  return json;
}

async function chamarModelo(
  no: No,
  deps: Dependencias,
  sistema: string,
  usuario: string,
  padrao: { modelo: string; temperatura: number },
): Promise<ResultadoDoNo> {
  const agente = campo(no.config, 'agent_id');
  const r = await chamarEdge(deps, 'llm-gateway', {
    model: campo(no.config, 'model') || padrao.modelo,
    messages: [
      { role: 'system', content: sistema },
      { role: 'user', content: usuario || `Execute a etapa "${no.label}".` },
    ],
    temperature: numero(no.config.temperature, padrao.temperatura),
    max_tokens: numero(no.config.max_tokens, 2000),
    workspace_id: deps.workspaceId,
    ...(agente && { agent_id: agente }),
  });
  const saida = texto(r.content);
  if (!saida.trim()) throw new Error('o modelo não devolveu resposta');
  return {
    saida,
    tokens: numero((r.tokens as Json | undefined)?.total, 0),
    custo: numero(r.cost_usd, 0),
  };
}

async function rodarAgente(no: No, deps: Dependencias, tarefa: string): Promise<ResultadoDoNo> {
  const agente = campo(no.config, 'agent_id');
  const ferramentas = no.config.tool_names;
  const r = await chamarEdge(
    deps,
    'smolagent-runtime',
    {
      action: ferramentas ? 'run_with_tools' : 'run',
      task: tarefa || `Execute a etapa "${no.label}".`,
      max_steps: numero(no.config.max_steps, 8),
      ...(agente && { agent_id: agente }),
      ...(campo(no.config, 'model') && { model: campo(no.config, 'model') }),
      ...(ferramentas ? { tool_names: ferramentas } : {}),
    },
    AGENTE_MS,
  );
  const saida = texto(r.answer);
  if (!saida.trim()) throw new Error('o agente não devolveu resposta');
  return {
    saida,
    tokens: numero(r.total_tokens, 0),
    custo: numero(r.total_cost_usd, 0),
    extras: { steps: r.steps },
  };
}

// ── CRM nativo ──────────────────────────────────────────────────────────────

const CAMPOS_DEAL = [
  'title', 'amount', 'currency', 'stage_id', 'pipeline_id', 'contact_id', 'company_id', 'owner_id',
  'expected_close_at', 'external_ref',
]; // prettier-ignore
const CAMPOS_CONTATO = ['full_name', 'email', 'phone', 'job_title', 'company_id'];

const CRM: Record<string, { tabela: string; campos: string[]; exige: string[] }> = {
  'deal.create': { tabela: 'crm_deals', campos: CAMPOS_DEAL, exige: ['title'] },
  'deal.update': { tabela: 'crm_deals', campos: [...CAMPOS_DEAL, 'status'], exige: [] },
  'deal.move_stage': {
    tabela: 'crm_deals',
    campos: ['stage_id', 'pipeline_id', 'status'],
    exige: ['stage_id'],
  },
  'contact.create': {
    tabela: 'crm_contacts',
    campos: [...CAMPOS_CONTATO, 'external_ref'],
    exige: ['full_name'],
  },
  'contact.update': { tabela: 'crm_contacts', campos: CAMPOS_CONTATO, exige: [] },
  'company.create': {
    tabela: 'crm_companies',
    campos: ['name', 'domain', 'industry', 'country', 'size_band', 'external_ref'],
    exige: ['name'],
  },
};

/** Grava no CRM com a RLS de quem executa e despacha o evento para a automação dos agentes. */
async function executarCrm(no: No, estado: Estado, deps: Dependencias): Promise<ResultadoDoNo> {
  const operacao = campo(no.config, 'operation') || 'deal.create';
  const alvo = CRM[operacao];
  if (!alvo) throw new Error(`operação de CRM não suportada (${operacao})`);
  const [entidade, acao] = operacao.split('.');

  const anterior = lerJson(entradaDoNo(estado));
  const valores: Json = {
    ...(anterior && typeof anterior === 'object' && !Array.isArray(anterior)
      ? (anterior as Json)
      : {}),
    ...((no.config.fields ?? no.config.params ?? {}) as Json),
  };
  const linha: Json = Object.fromEntries(
    alvo.campos.filter((c) => valores[c] !== undefined).map((c) => [c, valores[c]]),
  );
  const falta = alvo.exige.find((c) => !linha[c]);
  if (falta) throw new Error(`${falta} é obrigatório para ${operacao}`);
  if (!Object.keys(linha).length) throw new Error(`nenhum campo para ${operacao}`);

  let id: string;
  if (acao === 'create') {
    const { data, error } = await deps.supabase
      .from(alvo.tabela)
      .insert({
        ...linha,
        ...(entidade === 'deal' && { status: 'open' }),
        workspace_id: deps.workspaceId,
        user_id: deps.userId,
      })
      .select('id')
      .single();
    if (error || !data) throw new Error(error?.message ?? 'o registro não foi criado');
    id = String(data.id);
  } else {
    id = texto(valores.id ?? valores[`${entidade}_id`]);
    if (!id) throw new Error(`id é obrigatório para ${operacao}`);
    const { data, error } = await deps.supabase
      .from(alvo.tabela)
      .update(linha)
      .eq('id', id)
      .eq('workspace_id', deps.workspaceId)
      .select('id');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error('registro não encontrado ou sem permissão');
  }

  const eventos = [
    acao === 'create' ? 'created' : acao === 'move_stage' ? 'stage_changed' : 'updated',
    ...(acao !== 'create' && ['won', 'lost'].includes(texto(linha.status))
      ? [texto(linha.status)]
      : []),
  ].map((e) => `${entidade}.${e}`);
  const semDespacho: string[] = [];
  for (const evento of eventos) {
    try {
      await chamarEdge(deps, 'crm-event-dispatch', {
        workspace_id: deps.workspaceId,
        event_type: evento,
        entity_type: entidade,
        entity_id: id,
        dedupe_key: `workflow:${deps.runId}:${no.id}:${id}:${evento}`,
        payload: linha,
      });
    } catch (e) {
      // O registro já está gravado: a falha do aviso aparece na saída, não desfaz o passo.
      console.warn(
        'workflow-engine-v2: evento de CRM não despachado',
        evento,
        (e as Error).message,
      );
      semDespacho.push(evento);
    }
  }
  return {
    saida: JSON.stringify({
      ok: true,
      entity: entidade,
      id,
      operation: operacao,
      ...(semDespacho.length && { events_not_dispatched: semDespacho }),
    }),
  };
}

// ── Ferramentas externas ────────────────────────────────────────────────────

/** Chama uma URL escrita pelo usuário: só destino público e sem seguir redirecionamento. */
async function chamarFora(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetchPublic(url, { timeoutMs: PASSO_MS, init: { ...init, redirect: 'error' } });
  } catch (e) {
    if (e instanceof UrlGuardError) throw new Error(`endereço recusado: ${e.message}`);
    throw e;
  }
}

type ServidorMcp = { url: string; headers: Record<string, string> };

async function resolverServidorMcp(deps: Dependencias, referencia: string): Promise<ServidorMcp> {
  const colunas = 'url, endpoint, auth_config';
  const ehId = /^[0-9a-f-]{36}$/i.test(referencia);
  // Um `eq` por coluna, e não um `.or()` montado com texto do usuário.
  let achado: Json | null = null;
  for (const coluna of ehId ? ['id'] : ['name', 'display_name']) {
    const { data, error } = await deps.supabase
      .from('mcp_servers')
      .select(colunas)
      .eq(coluna, referencia)
      .eq('workspace_id', deps.workspaceId)
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    achado ??= data as Json | null;
  }
  const url = texto(achado?.url || achado?.endpoint);
  if (!url) throw new Error(`servidor MCP "${referencia}" não encontrado neste workspace`);
  const auth = (achado?.auth_config ?? {}) as Json;
  return {
    url: url.replace(/\/$/, ''),
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(auth.token ? { Authorization: `Bearer ${texto(auth.token)}` } : {}),
      ...(auth.api_key ? { 'X-API-Key': texto(auth.api_key) } : {}),
    },
  };
}

/** Corpo JSON-RPC, que o servidor MCP pode devolver direto ou como evento SSE. */
async function lerRespostaMcp(resp: Response): Promise<Json> {
  const corpo = await resp.text();
  if (!corpo.trim()) return {};
  if (!/event-stream/i.test(resp.headers.get('content-type') ?? ''))
    return JSON.parse(corpo) as Json;
  const mensagens = corpo
    .split('\n')
    .filter((l) => l.startsWith('data:'))
    .map((l) => lerJson(l.slice(5).trim()) as Json);
  return mensagens.find((m) => 'result' in m || 'error' in m) ?? {};
}

/** JSON-RPC sobre Streamable HTTP, o mesmo protocolo de `src/lib/mcp/mcpClient.ts`. */
async function chamarFerramentaMcp(
  servidor: ServidorMcp,
  ferramenta: string,
  argumentos: unknown,
): Promise<string> {
  let sessao: string | null = null;
  const enviar = async (metodo: string, params: Json, notificacao = false): Promise<Json> => {
    const resp = await chamarFora(servidor.url, {
      method: 'POST',
      headers: { ...servidor.headers, ...(sessao ? { 'Mcp-Session-Id': sessao } : {}) },
      body: JSON.stringify({
        jsonrpc: '2.0',
        ...(notificacao ? {} : { id: crypto.randomUUID() }),
        method: metodo,
        params,
      }),
    });
    sessao = resp.headers.get('Mcp-Session-Id') ?? sessao;
    if (!resp.ok) throw new Error(`o servidor MCP respondeu ${resp.status} em ${metodo}`);
    const corpo = await lerRespostaMcp(resp);
    if (corpo.error)
      throw new Error(`MCP ${metodo}: ${texto((corpo.error as Json).message ?? corpo.error)}`);
    return (corpo.result ?? {}) as Json;
  };

  await enviar('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'workflow-engine-v2', version: '1.0.0' },
  });
  await enviar('notifications/initialized', {}, true);
  const r = await enviar('tools/call', { name: ferramenta, arguments: argumentos });
  const partes = (Array.isArray(r.content) ? r.content : []) as Array<{
    type?: string;
    text?: string;
  }>;
  const saida = partes.filter((p) => p.type === 'text').map((p) => p.text ?? '').join('\n') || JSON.stringify(r); // prettier-ignore
  if (r.isError) throw new Error(`a ferramenta ${ferramenta} falhou: ${saida.slice(0, 300)}`);
  return saida;
}

async function chamarHuggingFace(cfg: Json, deps: Dependencias, entrada: string): Promise<string> {
  const token = Deno.env.get('HF_API_TOKEN');
  if (!token) throw new Error('HF_API_TOKEN não configurado');
  // Não passa pelo llm-gateway, que é quem confere o orçamento nos outros nós.
  const { data: orcamento } = await deps.admin.rpc('check_budget', {
    p_workspace_id: deps.workspaceId,
  });
  if (orcamento?.configured && !orcamento.allowed)
    throw new Error('orçamento do workspace esgotado');
  const modelo = campo(cfg, 'hf_model') || 'dslim/bert-base-NER';
  if (!/^[\w.-]+(\/[\w.-]+)?$/.test(modelo)) throw new Error('hf_model inválido');
  const corpo =
    campo(cfg, 'hf_task') === 'zero-shot-classification'
      ? {
          inputs: entrada.slice(0, 1000),
          parameters: { candidate_labels: cfg.labels ?? ['positive', 'negative', 'neutral'] },
        }
      : { inputs: entrada.slice(0, 2000) };
  const resp = await fetchWithTimeout(
    `https://router.huggingface.co/hf-inference/models/${modelo}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(corpo),
      timeoutMs: PASSO_MS,
    },
  );
  if (!resp.ok) throw new Error(`o modelo ${modelo} respondeu ${resp.status}`);
  return JSON.stringify(await resp.json(), null, 2);
}

/** Nós `tool`, `tool_call` e `api_connector`. */
async function executarFerramenta(
  no: No,
  estado: Estado,
  deps: Dependencias,
): Promise<ResultadoDoNo> {
  const cfg = no.config;
  const entrada = entradaDoNo(estado);
  const parametros = (cfg.params ?? cfg.arguments) as Json | undefined;
  // O editor grava `params: {}` por padrão: vazio significa "use a saída do nó anterior".
  const argumentos = parametros && Object.keys(parametros).length ? parametros : { input: entrada };
  const modo =
    campo(cfg, 'tool_type') ||
    (no.type === 'api_connector' || campo(cfg, 'connector_slug') ? 'api_connector' : '') ||
    (no.type === 'tool_call' ? 'hf_inference' : 'http');

  switch (modo) {
    case 'mcp':
    case 'api_connector': {
      // O conector não tem executor próprio: ele é o servidor MCP de mesmo nome no workspace.
      const ferramenta =
        campo(cfg, 'tool_name') || campo(cfg, 'operation_id') || campo(cfg, 'mcp_tool');
      const servidor =
        campo(cfg, 'mcp_server') || campo(cfg, 'connector_slug') || campo(cfg, 'server_id');
      if (!servidor) throw new Error('escolha o servidor da ferramenta');
      if (!ferramenta) throw new Error('escolha a ferramenta');
      return {
        saida: await chamarFerramentaMcp(
          await resolverServidorMcp(deps, servidor),
          ferramenta,
          argumentos,
        ),
      };
    }
    case 'edge_function': {
      const nome = campo(cfg, 'function_name') || campo(cfg, 'tool_name');
      // O nome entra no caminho da URL: sem isto, `../rest/v1/...` sairia da pasta de functions.
      if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(nome))
        throw new Error('function_name ausente ou inválido');
      return {
        saida: JSON.stringify(
          await chamarEdge(deps, nome, {
            action: cfg.function_action,
            text: entrada,
            ...((cfg.extra_params ?? parametros ?? {}) as Json),
          }),
        ),
      };
    }
    case 'hf_inference':
      return { saida: await chamarHuggingFace(cfg, deps, entrada) };
    case 'webhook': {
      const url = campo(cfg, 'webhook_url') || campo(cfg, 'url');
      if (!url) throw new Error('informe a URL do webhook');
      const entrega = await deliverWebhook({
        url,
        secret: await segredoDoWebhook(
          deps.supabase,
          deps.workspaceId,
          campo(cfg, 'webhook_secret'),
        ),
        event: 'workflow.webhook',
        payload: {
          event: 'workflow.webhook',
          timestamp: new Date().toISOString(),
          data: { input: entrada, node_id: no.id, run_id: deps.runId },
        },
        timeoutMs: PASSO_MS,
        retries: 2,
      });
      if (!entrega.success) throw new Error(`webhook não entregue: ${entrega.error}`);
      return { saida: JSON.stringify({ delivered: true, attempts: entrega.attempts }) };
    }
    case 'smolagent': {
      const nomes = Array.isArray(cfg.available_tools) ? cfg.available_tools.join(', ') : '';
      const r = await chamarModelo(
        no,
        deps,
        `You are a smolagent — a code-first AI agent. Given a task, write Python code to solve it.\nYou can use: print(), len(), sorted(), json, math, datetime, re.${nomes ? `\nAvailable tools: ${nomes}\nCall tools with: result = tool_name(args)` : ''}\nAssign the final result to a variable called 'result'.\nRespond with:\n1. Code block\n2. "RESULT:" followed by the expected output`,
        `Task: ${campo(cfg, 'task') || entrada}`,
        { modelo: 'huggingface/Qwen/Qwen3-30B-A3B', temperatura: 0.2 },
      );
      const resultado = /RESULT:\s*([\s\S]*?)$/i.exec(r.saida);
      return { ...r, saida: resultado ? resultado[1].trim() : r.saida, extras: { code: r.saida } };
    }
    case 'http': {
      const url = campo(cfg, 'url') || campo(cfg, 'endpoint');
      if (!url) throw new Error('informe a URL da ferramenta');
      const metodo = (campo(cfg, 'method') || 'POST').toUpperCase();
      const resp = await chamarFora(url, {
        method: metodo,
        headers: {
          'Content-Type': 'application/json',
          ...((cfg.headers ?? {}) as Record<string, string>),
        },
        ...(metodo === 'GET' || metodo === 'HEAD'
          ? {}
          : { body: JSON.stringify(cfg.body ?? argumentos) }),
      });
      const corpo = await resp.text();
      if (!resp.ok)
        throw new Error(`a ferramenta respondeu ${resp.status}: ${corpo.slice(0, 300)}`);
      return { saida: corpo };
    }
    default:
      throw new Error(`tipo de ferramenta não suportado (${modo})`);
  }
}

// ── Demais nós ──────────────────────────────────────────────────────────────

function transformar(no: No, entrada: string): string {
  const tipo = campo(no.config, 'transform_type') || 'jq';
  const expressao = campo(no.config, 'expression') || '.';
  if (tipo === 'template') return aplicarModelo(expressao, entrada);
  if (expressao === '.' || expressao === '$') return entrada;
  if (tipo !== 'jq' && tipo !== 'jsonpath')
    throw new Error(`transformação não suportada (${tipo})`);
  // Só caminho (`.a.b[0]`): o motor não embute um interpretador de JQ.
  const achado = readPath(expressao.replace(/^\$/, ''), lerJson(entrada));
  if (achado === undefined) throw new Error(`"${expressao}" não existe no resultado anterior`);
  return texto(achado);
}

async function consultarBase(no: No, entrada: string, deps: Dependencias): Promise<ResultadoDoNo> {
  const pergunta = (campo(no.config, 'query') || entrada).slice(0, 2000);
  const bases = Array.isArray(no.config.collection_ids)
    ? (no.config.collection_ids as string[])
    : [];
  const limite = numero(no.config.top_k, 5);
  const minimo = numero(no.config.threshold, 0);
  const achados: Json[] = [];
  for (const base of bases.length ? bases : [null]) {
    const r = await chamarEdge(deps, 'semantic-search', {
      query: pergunta,
      knowledge_base_id: base,
      top_k: limite,
    });
    achados.push(...((r.results ?? []) as Json[]));
  }
  // A nota da busca por texto é outra escala: o corte só vale para a vetorial.
  const uteis = achados
    .filter((a) => a.matched_via !== 'vector' || numero(a.similarity, 0) >= minimo)
    .sort((a, b) => numero(b.similarity, 0) - numero(a.similarity, 0))
    .slice(0, limite);
  return { saida: JSON.stringify(uteis) };
}

async function consultarOraculo(
  no: No,
  entrada: string,
  deps: Dependencias,
): Promise<ResultadoDoNo> {
  const escolhidos = (Array.isArray(no.config.custom_models) ? no.config.custom_models : []).map(
    (m) => (typeof m === 'string' ? { model: m } : m),
  );
  const r = await chamarEdge(
    deps,
    'oracle-council',
    {
      query: entrada,
      mode: 'council',
      members: escolhidos.length >= 2 ? escolhidos : MEMBROS_DO_ORACULO,
      enable_peer_review: no.config.enable_peer_review === true,
    },
    CONSELHO_MS,
  );
  return {
    saida: texto(r.final_response),
    custo: numero((r.metrics as Json | undefined)?.total_cost_usd, 0),
  };
}

async function notificar(no: No, entrada: string, deps: Dependencias): Promise<ResultadoDoNo> {
  const canal = campo(no.config, 'channel') || 'in_app';
  const destino = campo(no.config, 'recipient') || (canal === 'in_app' ? deps.userId : '');
  if (!destino) throw new Error('informe o destinatário da notificação');
  const modelo = campo(no.config, 'template_id');
  const r = await chamarEdge(deps, 'notification-sender', {
    channel: canal,
    recipient: destino,
    subject: aplicarModelo(campo(no.config, 'subject'), entrada).slice(0, 500),
    message: (aplicarModelo(campo(no.config, 'body'), entrada) || entrada || no.label).slice(
      0,
      20_000,
    ),
    priority: campo(no.config, 'priority') || 'normal',
    ...(modelo && { template_id: modelo, template_vars: { input: entrada } }),
  });
  if (r.success === false) throw new Error(`notificação não enviada: ${texto(r.error)}`);
  return { saida: JSON.stringify(r) };
}

async function enfileirar(no: No, entrada: string, deps: Dependencias): Promise<ResultadoDoNo> {
  const fila = campo(no.config, 'queue_id');
  if (!fila) throw new Error('escolha a fila');
  const { data, error } = await deps.supabase
    .from('queue_items')
    .insert({
      queue_id: fila,
      workspace_id: deps.workspaceId,
      user_id: deps.userId,
      payload: { input: entrada },
      priority: numero(no.config.priority, 0),
      status: 'pending',
      timeout_ms: numero(no.config.timeout_ms, 30_000),
    })
    .select('id')
    .single();
  if (error || !data) throw new Error(error?.message ?? 'o item não entrou na fila');
  return { saida: JSON.stringify({ queued: data.id }) };
}

async function rodarSubFluxo(
  deps: Dependencias,
  id: string,
  entrada: string,
): Promise<ResultadoDoNo> {
  if (!id) throw new Error('escolha o workflow que este bloco executa');
  const r = await deps.rodarWorkflow(id, entrada);
  if (r.status !== 'completed') {
    throw new Error(
      r.status === 'awaiting_approval'
        ? 'o sub-workflow parou para aprovação humana'
        : `o sub-workflow falhou: ${texto(r.error)}`,
    );
  }
  return { saida: texto(r.output), tokens: numero(r.tokens, 0), custo: numero(r.cost, 0) };
}

async function processarLote(no: No, estado: Estado, deps: Dependencias): Promise<ResultadoDoNo> {
  const alvo = campo(no.config, 'workflow_id');
  const itens = lerItens(estado, campo(no.config, 'items_path'));
  const paralelos = Math.min(10, Math.max(1, numero(no.config.concurrency, 3)));
  const parar = campo(no.config, 'error_policy') === 'fail_fast';
  if (itens.length > ITENS_POR_LOTE) {
    throw new Error(`a lista tem ${itens.length} itens e o lote aceita ${ITENS_POR_LOTE}`);
  }
  const resultados: string[] = [];
  const falhas: Array<{ item: unknown; error: string }> = [];
  let tokens = 0;
  let custo = 0;
  for (let i = 0; i < itens.length; i += paralelos) {
    const fatia = itens.slice(i, i + paralelos);
    const prontos = await Promise.allSettled(
      fatia.map((item) => rodarSubFluxo(deps, alvo, texto(item))),
    );
    prontos.forEach((p, j) => {
      if (p.status === 'fulfilled') {
        resultados.push(p.value.saida);
        tokens += p.value.tokens ?? 0;
        custo += p.value.custo ?? 0;
      } else falhas.push({ item: fatia[j], error: (p.reason as Error).message });
    });
    if (falhas.length && parar) throw new Error(`lote interrompido: ${falhas[0].error}`);
  }
  if (falhas.length && !resultados.length)
    throw new Error(`todos os itens falharam: ${falhas[0].error}`);
  return {
    saida: JSON.stringify({
      processed: resultados.length,
      failed: falhas.length,
      results: resultados,
      failures: falhas,
    }),
    tokens,
    custo,
  };
}

/** Executa um nó de trabalho. Os de controle (condição, laço, aprovação, fim) são do motor. */
export async function executarNo(
  no: No,
  estado: Estado,
  deps: Dependencias,
): Promise<ResultadoDoNo> {
  const entrada = entradaDoNo(estado);
  switch (no.type) {
    case 'trigger':
      return { saida: estado.input || '' };
    case 'llm_call': {
      const pedido = campo(no.config, 'user_prompt');
      return chamarModelo(
        no,
        deps,
        campo(no.config, 'system_prompt') ||
          `You are "${no.label}" in a workflow. ${campo(no.config, 'role')}`,
        !pedido
          ? entrada
          : /\{\{\s*input\s*\}\}/.test(pedido)
            ? aplicarModelo(pedido, entrada)
            : [pedido, entrada].filter(Boolean).join('\n\n'),
        { modelo: 'claude-sonnet-4-20250514', temperatura: 0.7 },
      );
    }
    case 'agent':
      if (!campo(no.config, 'agent_id')) throw new Error('escolha o agente');
      return rodarAgente(no, deps, campo(no.config, 'task') || entrada);
    case 'smolagent_runtime':
      return rodarAgente(no, deps, campo(no.config, 'task') || entrada);
    case 'knowledge':
      return consultarBase(no, entrada, deps);
    case 'oracle':
      return consultarOraculo(no, entrada, deps);
    case 'tool':
    case 'tool_call':
    case 'api_connector':
      return executarFerramenta(no, estado, deps);
    case 'crm_action':
      return executarCrm(no, estado, deps);
    case 'transform':
      return { saida: transformar(no, entrada) };
    case 'send_notification':
      return notificar(no, entrada, deps);
    case 'enqueue':
      return enfileirar(no, entrada, deps);
    case 'sub_workflow':
      return rodarSubFluxo(
        deps,
        campo(no.config, 'workflow_id'),
        no.config.pass_context === false ? '' : entrada,
      );
    case 'batch_process':
      if (!campo(no.config, 'workflow_id'))
        throw new Error('escolha o workflow que processa cada item');
      return processarLote(no, estado, deps);
    default:
      throw new Error(`o motor não sabe executar o tipo "${no.type}"`);
  }
}
