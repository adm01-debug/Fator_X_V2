import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { z } from 'https://deno.land/x/zod@v3.22.4/mod.ts';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  checkRateLimit,
  getRateLimitIdentifier,
  RATE_LIMITS,
  deliverWebhook,
  createRateLimitResponse,
  authenticateRequest,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

// ═══ Types ═══
interface GraphNode {
  id: string;
  type: string;
  label: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  config: Record<string, any>;
}

interface GraphEdge {
  from: string;
  to: string;
  condition?: string;
}

interface WorkflowGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  entry_node: string;
}

interface WorkflowState {
  _current_node: string;
  _history: string[];
  _iteration_count: Record<string, number>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  _output: any;
  input: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  [key: string]: any;
}

// ═══ Constants ═══
const MAX_ITERATIONS = 50;
const STEP_TIMEOUT_MS = 30000;
const _SPACE_TIMEOUT = 120000;

// ═══ Helpers ═══
function safeEvalCondition(condition: string, state: WorkflowState): boolean {
  const output = String(state._output || '').toLowerCase();
  const cond = condition.toLowerCase();
  if (cond.includes('contains:')) {
    const search = cond.split('contains:')[1]?.trim();
    return output.includes(search || '');
  }
  if (cond === 'default' || cond === 'else') return true;
  if (cond.startsWith('length>')) {
    const threshold = parseInt(cond.split('>')[1] || '0');
    return output.length > threshold;
  }
  return false;
}

type StepDeps = {
  supabaseUrl: string;
  authHeader: string;
  supabaseKey: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  workspaceId: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: cliente service_role tipado dinamicamente
  supabase: any;
  hfToken?: string | null;
};

// `crm_action`: grava no CRM nativo e emite o evento de automacao. Espelha
// `executeCrmAction` do agent-workflow-runner (o runner exige `workflow_id`
// persistido e nao expoe leitura de run, entao nao da para delega-lo por HTTP).
const CRM_CAMPOS: Record<string, string[]> = {
  deal_create: ['title', 'amount', 'currency', 'stage_id', 'pipeline_id', 'contact_id', 'company_id', 'owner_id', 'expected_close_at', 'external_ref'],
  deal_update: ['title', 'amount', 'currency', 'stage_id', 'pipeline_id', 'contact_id', 'company_id', 'owner_id', 'status', 'expected_close_at', 'external_ref'],
  contact_create: ['full_name', 'email', 'phone', 'job_title', 'company_id'],
  contact_update: ['full_name', 'email', 'phone', 'job_title', 'company_id'],
  company_create: ['name', 'domain', 'industry', 'country', 'size_band', 'external_ref'],
};

function onlyFields(src: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (src[k] !== undefined) out[k] = src[k];
  return out;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- fronteira JSON dinamica
async function executarCrmAction(node: any, state: WorkflowState, deps: StepDeps): Promise<any> {
  const cfg = node.config || {};
  const operacao = String(cfg.operation || 'deal.create');
  const workspace = String(cfg.workspace_id || deps.workspaceId || '');
  if (!workspace) throw new Error(`"${node.label}": workspace_id ausente para crm_action`);

  const campos: Record<string, unknown> = { ...(cfg.fields ?? cfg.params ?? {}) };
  // Herda o resultado do no anterior quando os campos nao forem explicitos.
  const anterior = state._output;
  if (anterior && typeof anterior === 'object' && !Array.isArray(anterior)) {
    for (const [k, v] of Object.entries(anterior as Record<string, unknown>)) {
      if (campos[k] === undefined) campos[k] = v;
    }
  }

  const [entidade, acao] = operacao.split('.');
  const chave = `${entidade}_${acao}`;
  const tabela =
    entidade === 'deal' ? 'crm_deals' : entidade === 'contact' ? 'crm_contacts' : entidade === 'company' ? 'crm_companies' : '';
  if (!tabela) throw new Error(`"${node.label}": entidade CRM nao suportada (${entidade})`);

  const emitir = async (tipo: string, entityType: string, entityId: string, payload: unknown) => {
    const { error } = await deps.supabase.from('crm_events').insert({
      workspace_id: workspace,
      event_type: tipo,
      entity_type: entityType,
      entity_id: entityId,
      dedupe_key: `workflow:${node.id}:${entityId}:${tipo}`,
      payload,
      status: 'pending',
    });
    // Auditoria nao pode derrubar o fluxo de negocio.
    if (error) console.warn(`crm_events insert falhou (${tipo}): ${error.message}`);
  };

  if (acao === 'create') {
    const linha: Record<string, unknown> = {
      ...onlyFields(campos, CRM_CAMPOS[chave] || []),
      workspace_id: workspace,
    };
    if (entidade === 'deal') linha.status = 'open';
    if (entidade === 'deal' && !linha.title) throw new Error(`"${node.label}": title obrigatorio para deal.create`);
    if (entidade === 'contact' && !linha.full_name) throw new Error(`"${node.label}": full_name obrigatorio para contact.create`);
    if (entidade === 'company' && !linha.name) throw new Error(`"${node.label}": name obrigatorio para company.create`);
    const { data, error } = await deps.supabase.from(tabela).insert(linha).select('id').single();
    if (error) throw new Error(`"${node.label}": ${error.message}`);
    const id = String(data?.id ?? '');
    await emitir(`${entidade}.created`, entidade, id, linha);
    return { ok: true, entity: entidade, id, operation: operacao };
  }

  if (acao === 'update' || acao === 'move_stage') {
    const id = String(campos.id ?? campos[`${entidade}_id`] ?? '');
    if (!id) throw new Error(`"${node.label}": id obrigatorio para ${operacao}`);
    const linha =
      acao === 'move_stage'
        ? onlyFields(campos, ['stage_id', 'pipeline_id', 'status'])
        : onlyFields(campos, CRM_CAMPOS[chave] || []);
    if (!Object.keys(linha).length) throw new Error(`"${node.label}": nenhum campo para ${operacao}`);
    if (acao === 'move_stage' && !linha.stage_id) throw new Error(`"${node.label}": stage_id obrigatorio para deal.move_stage`);
    const { error } = await deps.supabase.from(tabela).update(linha).eq('id', id).eq('workspace_id', workspace);
    if (error) throw new Error(`"${node.label}": ${error.message}`);
    await emitir(acao === 'move_stage' ? `${entidade}.stage_changed` : `${entidade}.updated`, entidade, id, linha);
    if (entidade === 'deal' && (linha.status === 'won' || linha.status === 'lost')) {
      await emitir(`deal.${linha.status}`, entidade, id, linha);
    }
    return { ok: true, entity: entidade, id, operation: operacao };
  }

  throw new Error(`"${node.label}": operacao CRM nao suportada (${operacao})`);
}

// ═══ Cliente MCP (JSON-RPC sobre Streamable HTTP) ═══
// Mesmo protocolo do `NexusMCPClient` do front (`src/lib/mcp/mcpClient.ts`):
// `initialize` + `notifications/initialized` + `tools/call`, com sessao em
// `Mcp-Session-Id`. O motor roda no servidor, entao o servidor MCP e resolvido
// em `mcp_servers` (por id, nome ou exibicao) e nao no browser.
type ServidorMCP = { url: string; headers: Record<string, string> };

async function resolverServidorMCP(deps: StepDeps, referencia: string): Promise<ServidorMCP> {
  const ehUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(referencia);
  const { data, error } = await (ehUuid
    ? deps.supabase
        .from('mcp_servers')
        .select('id, url, endpoint, auth_config')
        .eq('id', referencia)
        .maybeSingle()
    : deps.supabase
        .from('mcp_servers')
        .select('id, url, endpoint, auth_config')
        .or(`name.eq.${referencia},display_name.eq.${referencia}`)
        .limit(1)
        .maybeSingle());
  if (error) throw new Error(`mcp_servers: ${error.message}`);
  const alvo = data?.url || data?.endpoint;
  if (!alvo) throw new Error(`servidor MCP "${referencia}" nao encontrado em mcp_servers`);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const auth = (data?.auth_config || {}) as Record<string, unknown>;
  if (auth.token) headers.Authorization = `Bearer ${String(auth.token)}`;
  if (auth.api_key) headers['X-API-Key'] = String(auth.api_key);
  return { url: String(alvo).replace(/\/$/, ''), headers };
}

async function chamarFerramentaMCP(
  server: ServidorMCP,
  ferramenta: string,
  argumentos: Record<string, unknown>,
): Promise<string> {
  let sessao: string | null = null;

  const enviar = async (
    method: string,
    params: Record<string, unknown>,
    comId: boolean,
  ): Promise<Record<string, unknown>> => {
    const headers = { ...server.headers };
    if (sessao) headers['Mcp-Session-Id'] = sessao;
    const resp = await fetch(server.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        ...(comId ? { id: crypto.randomUUID() } : {}),
        method,
        params,
      }),
      signal: AbortSignal.timeout(STEP_TIMEOUT_MS),
    });
    const novo = resp.headers.get('Mcp-Session-Id');
    if (novo) sessao = novo;
    if (!resp.ok) throw new Error(`MCP ${method} respondeu HTTP ${resp.status}`);

    const texto = await resp.text();
    if (!texto.trim()) return {};
    const corpo = JSON.parse(texto);
    if (corpo?.error) {
      throw new Error(`MCP ${method}: ${corpo.error.message || JSON.stringify(corpo.error)}`);
    }
    return corpo?.result ?? {};
  };

  await enviar(
    'initialize',
    {
      protocolVersion: '2025-03-26',
      capabilities: { tools: {} },
      clientInfo: { name: 'workflow-engine-v2', version: '1.0.0' },
    },
    true,
  );
  await enviar('notifications/initialized', {}, false);

  const resultado = (await enviar(
    'tools/call',
    { name: ferramenta, arguments: argumentos },
    true,
  )) as { content?: { type?: string; text?: string }[]; isError?: boolean };

  const texto =
    resultado?.content
      ?.filter((c) => c?.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text)
      .join('\n') || JSON.stringify(resultado);

  if (resultado?.isError) {
    throw new Error(`MCP tools/call (${ferramenta}): ${texto.slice(0, 300)}`);
  }
  return texto;
}

// Nos `tool` e `api_connector`: executa a ferramenta externa declarada na config.
// Cobre os destinos que a UI oferece em `NODE_DEFAULTS.tool` (mcp/http) mais os
// modos que o motor ja suportava (webhook, edge_function, hf_inference).
async function executarFerramentaExterna(
  node: GraphNode,
  state: WorkflowState,
  deps: StepDeps,
): Promise<string> {
  const cfg = node.config || {};
  const entrada =
    typeof state._output === 'string' ? state._output : JSON.stringify(state._output ?? state.input);
  const modo = String(
    cfg.tool_type || cfg.connector_type || (cfg.connector_slug ? 'api_connector' : 'http'),
  );


  const chamarEdge = async (nome: string, corpo: unknown): Promise<string> => {
    const resp = await fetch(`${deps.supabaseUrl}/functions/v1/${nome}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: deps.authHeader,
        apikey: deps.supabaseKey,
      },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(STEP_TIMEOUT_MS),
    });
    const texto = await resp.text();
    if (!resp.ok) throw new Error(`"${node.label}": ${nome} respondeu HTTP ${resp.status}: ${texto.slice(0, 300)}`);
    return texto;
  };

  // `api_connector` da UI traz `connector_slug`/`operation_id`/`params`. Nao
  // existe edge `api-connector-executor` no projeto, entao o conector e
  // resolvido como o servidor MCP de mesmo slug/URL — o caminho de integracao
  // que o sistema realmente tem.
  if (modo === 'api_connector') {
    const slug = String(cfg.connector_slug || '');
    if (!slug) throw new Error(`"${node.label}": connector_slug ausente`);
    if (!cfg.operation_id) throw new Error(`"${node.label}": operation_id ausente`);
    const server = await resolverServidorMCP(deps, slug);
    return chamarFerramentaMCP(
      server,
      String(cfg.operation_id),
      (cfg.params as Record<string, unknown>) ?? { input: entrada },
    );
  }

  // `mcp` e o default do no na UI: delega ao executor de ferramentas MCP.
  if (modo === 'mcp') {
    const toolName = cfg.tool_name || cfg.mcp_tool;
    const referencia = cfg.mcp_server || cfg.server_id;
    if (!toolName) throw new Error(`"${node.label}": tool_name ausente para tool_type mcp`);
    if (!referencia) throw new Error(`"${node.label}": mcp_server ausente para tool_type mcp`);
    const server = await resolverServidorMCP(deps, String(referencia));
    return chamarFerramentaMCP(
      server,
      String(toolName),
      (cfg.params as Record<string, unknown>) ??
        (cfg.arguments as Record<string, unknown>) ?? { input: entrada },
    );
  }

  if (modo === 'edge_function') {
    const fn = cfg.function_name || cfg.tool_name;
    if (!fn) throw new Error(`"${node.label}": function_name ausente`);
    return chamarEdge(String(fn), cfg.arguments ?? { input: entrada });
  }

  if (modo === 'hf_inference') {
    if (!deps.hfToken) throw new Error(`"${node.label}": HF_API_TOKEN nao configurado`);
    const modelo = cfg.hf_model || 'dslim/bert-base-NER';
    const resp = await fetch(`https://router.huggingface.co/hf-inference/models/${modelo}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deps.hfToken}` },
      body: JSON.stringify({ inputs: entrada.slice(0, 2000) }),
      signal: AbortSignal.timeout(STEP_TIMEOUT_MS),
    });
    return JSON.stringify(await resp.json());
  }

  const url = cfg.url || cfg.endpoint || cfg.webhook_url;
  if (!url) throw new Error(`"${node.label}": url ausente para connector ${modo}`);
  const metodo = String(cfg.method || 'POST').toUpperCase();

  // `webhook`: entrega assinada com retry, mesmo caminho dos demais nos.
  if (modo === 'webhook') {
    const entrega = await deliverWebhook({
      url: String(url),
      secret: cfg.webhook_secret as string | undefined,
      event: 'workflow.webhook',
      payload: {
        event: 'workflow.webhook',
        timestamp: new Date().toISOString(),
        data: { input: entrada, node_id: node.id, run_id: node.id },
      },
      timeoutMs: STEP_TIMEOUT_MS,
      retries: 2,
    });
    if (!entrega.success) throw new Error(`"${node.label}": webhook falhou (${entrega.error})`);
    return JSON.stringify({ delivered: true, attempts: entrega.attempts });
  }

  // `http`/`api_connector`: chamada direta com os headers da config.
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (cfg.headers && typeof cfg.headers === 'object') {
    for (const [k, v] of Object.entries(cfg.headers as Record<string, unknown>)) {
      headers[k] = String(v);
    }
  }
  const resp = await fetch(String(url), {
    method: metodo,
    headers,
    body: metodo === 'GET' || metodo === 'HEAD' ? undefined : JSON.stringify(cfg.body ?? { input: entrada }),
    signal: AbortSignal.timeout(STEP_TIMEOUT_MS),
  });
  const texto = await resp.text();
  if (!resp.ok) throw new Error(`"${node.label}": ${url} respondeu HTTP ${resp.status}: ${texto.slice(0, 300)}`);
  return texto;
}

// ═══ Input Schema ═══
const WorkflowInput = z.object({
  workflow_id: z.string().uuid(),
  input: z.string().default(''),
  resume_run_id: z.string().uuid().optional(),
});

serve(handlerComTelemetria('workflow-engine-v2', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  // Rate limiting (Etapa 14)
  const identifier = await getRateLimitIdentifier(req);
  const rate = checkRateLimit(identifier, RATE_LIMITS.heavy);
  if (!rate.allowed) return createRateLimitResponse(rate, getCorsHeaders(req));

  // Etapa 022 do docs/qa/04-PLANO.md: a linha
  //   const authHeader = req.headers.get('Authorization') || `Bearer ${anonKey}`
  // tratava AUSENCIA de credencial como credencial `anon` valida (mesma forma do
  // SEC-05 em a2a-server:235), e esse header fabricado era repassado a cada no do
  // grafo que chama outra function — propagando identidade inventada pelo motor
  // inteiro. Agora o motor exige um usuario de verdade e propaga o header dele.
  const auth = await authenticateRequest(req);
  if (auth.error) return auth.error;
  const authHeader = req.headers.get('Authorization')!;

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const body = await req.json();
    const parsed = WorkflowInput.safeParse(body);
    if (!parsed.success)
      return jsonResponse(req, { error: 'Invalid input', details: parsed.error.flatten() }, 400);
    const { workflow_id, input, resume_run_id } = parsed.data;

    const streamRequested = req.headers.get('accept') === 'text/event-stream';

    // Load workflow
    const { data: workflow, error: wfErr } = await supabase
      .from('workflows')
      .select('*')
      .eq('id', workflow_id)
      .single();
    if (wfErr || !workflow) return jsonResponse(req, { error: 'Workflow not found' }, 404);

    // `crm_action` e `enqueue` gravam linhas com RLS por workspace; sem ele o
    // insert e rejeitado. Vem da propria definicao do workflow.
    const workspaceId = (workflow.workspace_id as string | null) ?? null;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    const wfConfig = (workflow.config || {}) as Record<string, any>;
    const graph: WorkflowGraph = {
      nodes: (wfConfig.nodes as GraphNode[]) || [],
      // O editor (WorkflowsPage.tsx) grava source/target no formato do React Flow;
      // o motor lia from/to. Sem esta normalizacao nenhuma aresta casava com o no
      // atual e todo workflow executado parava no primeiro passo.
      edges: ((wfConfig.edges as Record<string, unknown>[]) || [])
        .map((e) => e as unknown as GraphEdge & { source?: string; target?: string })
        .map((e) => ({
          ...e,
          from: e.from ?? e.source ?? '',
          to: e.to ?? e.target ?? '',
        }))
        .filter((e) => e.from && e.to),
      // Vazio = resolvido abaixo pelo primeiro no sem aresta de entrada.
      // `step_0` so existe no grafo de fallback montado a partir de
      // `workflow_steps`; fixa-lo aqui quebrava o grafo do editor.
      entry_node: (wfConfig.entry_node as string) || '',
    };

    // O editor (WorkflowsPage / WorkflowCanvas) grava o no no formato do React Flow:
    // `{ id, type, position, data }`, com `label` e `config` DENTRO de `data`. O
    // motor lia `node.label` e `node.config` no topo, entao chegava `undefined` e
    // todo no de configuracao usava o default. Sem esta normalizacao, `start`,
    // `tool`, `crm_action`, `send_notification` etc. executavam vazios.
    graph.nodes = graph.nodes.map((n) => {
      const data = (n as unknown as { data?: Record<string, unknown> }).data;
      if (!data || typeof data !== 'object') return n;
      const cfg = (data.config ?? data.settings ?? data) as Record<string, unknown>;
      return {
        ...n,
        label: (n.label as string) || (data.label as string) || n.type,
        config: { ...cfg, ...((n.config as Record<string, unknown>) || {}) },
      };
    });

    // Os tipos do editor e do motor divergiram por nome. Sem o alias, `condition`,
    // `human_approval` e `output` da UI nunca casavam com `conditional`,
    // `hitl_gate` e `end` do motor — o grafo parava no primeiro no de controle.
    const NODE_ALIAS: Record<string, string> = {
      condition: 'conditional',
      human_approval: 'hitl_gate',
      output: 'end',
      cron_trigger: 'trigger',
      webhook_trigger: 'trigger',
      start: 'trigger',
    };
    graph.nodes = graph.nodes.map((n) => ({ ...n, type: NODE_ALIAS[n.type] || n.type }));

    // Sem `entry_node` declarado, entrar pelo primeiro no que nao tem aresta de
    // entrada. Antes o motor ia direto para `step_0`, que nao existe no grafo
    // montado pelo editor, e retornava "completed" sem executar nada.
    if (!wfConfig.entry_node) {
      const targets = new Set(graph.edges.map((e) => e.to));
      const root = graph.nodes.find((n) => !targets.has(n.id));
      if (root) graph.entry_node = root.id;
    }

    // If no graph nodes, fall back to sequential steps
    if (graph.nodes.length === 0) {
      const { data: steps } = await supabase
        .from('workflow_steps')
        .select('*')
        .eq('workflow_id', workflow_id)
        .order('step_order', { ascending: true });
      if (steps && steps.length > 0) {
        for (let i = 0; i < steps.length; i++) {
          graph.nodes.push({
            id: `step_${i}`,
            type: 'llm_call',
            label: steps[i].name,
            config: { role: steps[i].role, agent_id: steps[i].agent_id },
          });
          if (i > 0) graph.edges.push({ from: `step_${i - 1}`, to: `step_${i}` });
        }
        graph.nodes.push({ id: 'end', type: 'end', label: 'End', config: {} });
        graph.edges.push({ from: `step_${steps.length - 1}`, to: 'end' });
        graph.entry_node = 'step_0';
      }
    }

    if (graph.nodes.length === 0) return jsonResponse(req, { error: 'No nodes in workflow' }, 400);

    // Initialize or resume state
    let state: WorkflowState;
    let runId: string;

    if (resume_run_id) {
      const { data: existingRun } = await supabase
        .from('workflow_runs')
        .select('*')
        .eq('id', resume_run_id)
        .single();
      if (!existingRun) return jsonResponse(req, { error: 'Run not found' }, 404);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
      const existingOutput = existingRun.output as Record<string, any> | null;
      state = (existingOutput?.state as WorkflowState) || {
        _current_node: graph.entry_node,
        _history: [],
        _iteration_count: {},
        _output: '',
        input,
      };
      runId = existingRun.id;
      await supabase.from('workflow_runs').update({ status: 'running' }).eq('id', runId);
    } else {
      state = {
        _current_node: graph.entry_node,
        _history: [],
        _iteration_count: {},
        _output: '',
        input,
      };
      const { data: run } = await supabase
        .from('workflow_runs')
        .insert({
          workflow_id,
          status: 'running',
          total_steps: graph.nodes.length,
        })
        .select('id')
        .single();
      runId = run?.id || '';
    }

    const gatewayUrl = `${supabaseUrl}/functions/v1/llm-gateway`;
    let totalTokens = 0,
      totalCost = 0,
      stepsExecuted = 0;

    const executeStep = async (node: GraphNode): Promise<void> => {
      if (node.type === 'llm_call') {
        const model = (node.config.model as string) || 'claude-sonnet-4-20250514';
        const systemPrompt =
          (node.config.system_prompt as string) ||
          `You are "${node.label}" in a workflow. ${node.config.role || ''}`;
        const resp = await fetch(gatewayUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
            apikey: supabaseKey,
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: (state._output as string) || state.input || '' },
            ],
            temperature: (node.config.temperature as number) || 0.7,
            max_tokens: (node.config.max_tokens as number) || 2000,
          }),
          signal: AbortSignal.timeout(STEP_TIMEOUT_MS),
        });
        const result = await resp.json();
        state._output = result.content || '';
        state[`${node.id}_output`] = state._output;
        totalTokens += result.tokens?.total || 0;
        totalCost += result.cost_usd || 0;
      } else if (node.type === 'trigger') {
        // No de entrada: propaga o input do run. Os nos de agendamento/webhook
        // nao executam nada aqui — quem dispara e o cron-executor e o
        // webhook-receiver, que chamam o motor com `input` ja resolvido.
        state._output = (state.input as string) || '';
        state[`${node.id}_output`] = state._output;
      } else if (node.type === 'crm_action') {
        // Grava no CRM nativo e emite o evento de automacao (crm_events), que e
        // o substituto dos webhooks do Bitrix24.
        const crmOut = await executarCrmAction(node, state, {
          supabaseUrl,
          authHeader,
          supabaseKey,
          workspaceId,
          supabase,
        });
        state._output = JSON.stringify(crmOut);
        state[`${node.id}_output`] = state._output;
      } else if (node.type === 'agent') {
        // Delega para um agente Nexus completo (com skills e personalidade).
        const agentId = node.config.agent_id as string;
        if (!agentId) throw new Error(`"${node.label}": agent_id ausente`);
        const { data: agentRow } = await supabase
          .from('agents')
          .select('name, config')
          .eq('id', agentId)
          .single();
        if (!agentRow) throw new Error(`"${node.label}": agente ${agentId} nao encontrado`);
        const agentCfg = (agentRow.config || {}) as { system_prompt?: string };
        const tarefa =
          (node.config.task as string) ||
          (typeof state._output === 'string' ? state._output : JSON.stringify(state._output ?? state.input));
        const resp = await fetch(`${supabaseUrl}/functions/v1/agent-invoke`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
            apikey: supabaseKey,
          },
          body: JSON.stringify({
            agent_id: agentId,
            message: tarefa,
            system_prompt: agentCfg.system_prompt,
          }),
          signal: AbortSignal.timeout(120_000),
        });
        const agentResult = await resp.json();
        if (!resp.ok) throw new Error(`"${node.label}": ${agentResult?.error || `HTTP ${resp.status}`}`);
        state._output =
          typeof agentResult?.content === 'string'
            ? agentResult.content
            : JSON.stringify(agentResult?.output ?? agentResult);
        state[`${node.id}_output`] = state._output;
        totalTokens += agentResult.tokens?.total || 0;
        totalCost += agentResult.cost_usd || 0;
      } else if (node.type === 'knowledge') {
        // Super Cerebro / RAG: busca semantica na base de conhecimento.
        const consulta =
          (node.config.query as string) ||
          (typeof state._output === 'string' ? state._output : JSON.stringify(state._output ?? state.input));
        const colecoes = (node.config.collection_ids as string[]) || [];
        const resp = await fetch(`${supabaseUrl}/functions/v1/semantic-search`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
            apikey: supabaseKey,
          },
          body: JSON.stringify({
            query: consulta,
            knowledge_base_id: colecoes[0],
            top_k: (node.config.top_k as number) || 5,
          }),
          signal: AbortSignal.timeout(STEP_TIMEOUT_MS),
        });
        const kb = await resp.json();
        if (!resp.ok) throw new Error(`"${node.label}": ${kb?.error || `HTTP ${resp.status}`}`);
        state._output = JSON.stringify(kb.results ?? kb);
        state[`${node.id}_output`] = state._output;
      } else if (node.type === 'oracle') {
        // Oráculo: conselho multi-modelo com sintese.
        const resp = await fetch(`${supabaseUrl}/functions/v1/oracle-council`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
            apikey: supabaseKey,
          },
          body: JSON.stringify({
            query:
              typeof state._output === 'string'
                ? state._output
                : JSON.stringify(state._output ?? state.input),
            mode: (node.config.preset as string) || 'rapido',
            members: (node.config.custom_models as unknown[]) || [],
            enable_peer_review: Boolean(node.config.enable_peer_review),
          }),
          signal: AbortSignal.timeout(180_000),
        });
        const oracleResult = await resp.json();
        if (!resp.ok) {
          throw new Error(`"${node.label}": ${oracleResult?.error || `HTTP ${resp.status}`}`);
        }
        state._output =
          typeof oracleResult === 'string'
            ? oracleResult
            : (oracleResult.synthesis ?? oracleResult.answer ?? JSON.stringify(oracleResult));
        state[`${node.id}_output`] = state._output;
        totalCost += Number(oracleResult.cost_usd ?? 0) || 0;
      } else if (node.type === 'tool') {
        state._output = await executarFerramentaExterna(node, state, {
          supabaseUrl,
          authHeader,
          supabaseKey,
          workspaceId,
          supabase,
          hfToken: Deno.env.get('HF_API_TOKEN'),
        });
        state[`${node.id}_output`] = state._output;
      } else if (node.type === 'transform') {
        // Transformacao declarativa. Sem interpretador JQ embarcado, o motor
        // suporta os operadores que o editor oferece; o resto passa adiante.
        const raw = state._output;
        const kind = (node.config.transform_type as string) || 'identity';
        const expr = (node.config.expression as string) || '';
        if (kind === 'jq' || kind === 'jsonpath') {
          try {
            const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
            // Caminho simples `.a.b[0]` — sem dependencia externa.
            const path = expr.replace(/^\./, '').split(/[.[\]]/).filter(Boolean);
            // eslint-disable-next-line @typescript-eslint/no-explicit-any -- percurso dinamico de JSON
            let cursor: any = parsed;
            for (const key of path) cursor = cursor?.[key];
            state._output = typeof cursor === 'string' ? cursor : JSON.stringify(cursor);
          } catch {
            state._output = typeof raw === 'string' ? raw : JSON.stringify(raw);
          }
        } else if (kind === 'template') {
          state._output = expr.replace(/\{\{\s*input\s*\}\}/g, String(raw ?? ''));
        } else {
          state._output = typeof raw === 'string' ? raw : JSON.stringify(raw);
        }
        state[`${node.id}_output`] = state._output;
      } else if (node.type === 'send_notification') {
        const resp = await fetch(`${supabaseUrl}/functions/v1/notification-sender`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
            apikey: supabaseKey,
          },
          body: JSON.stringify({
            channel: (node.config.channel as string) || 'in_app',
            recipient: (node.config.recipient as string) || 'workflow',
            subject: node.config.subject,
            message:
              (node.config.body as string) ||
              (typeof state._output === 'string' ? state._output : JSON.stringify(state._output)),
            template_id: node.config.template_id || undefined,
            priority: (node.config.priority as string) || 'normal',
          }),
          signal: AbortSignal.timeout(STEP_TIMEOUT_MS),
        });
        const notifyResult = await resp.json();
        state._output = JSON.stringify(notifyResult);
        state[`${node.id}_output`] = state._output;
      } else if (node.type === 'enqueue') {
        // Enfileira o item em `queue_items` para o queue-worker consumir.
        const { data: item, error: qErr } = await supabase
          .from('queue_items')
          .insert({
            queue_id: (node.config.queue_id as string) || null,
            workspace_id: workspaceId,
            payload: { input: state._output },
            priority: (node.config.priority as number) || 0,
            status: 'pending',
            timeout_ms: (node.config.timeout_ms as number) || 30_000,
          })
          .select('id')
          .single();
        if (qErr) throw new Error(`"${node.label}": ${qErr.message}`);
        state._output = JSON.stringify({ queued: item?.id });
        state[`${node.id}_output`] = state._output;
      } else if (node.type === 'batch_process') {
        // Aplica o sub-workflow (ou o conector) a cada item, respeitando
        // `batch_size`/`concurrency`/`error_policy`. Antes, cada item era apenas
        // repassado como `{ ok: true, item }` — o no nao processava nada.
        const raw = state._output;
        const itens: unknown[] = (() => {
          try {
            const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
            return Array.isArray(parsed) ? parsed : [parsed];
          } catch {
            return [raw];
          }
        })();
        const tamanho = Math.max(1, (node.config.batch_size as number) || 50);
        const concorrencia = Math.max(1, (node.config.concurrency as number) || 3);
        const politica = String(node.config.error_policy || 'continue_all');
        const alvoWorkflow = node.config.workflow_id as string | undefined;
        const resultados: unknown[] = [];
        const falhas: { item: unknown; error: string }[] = [];

        const processar = async (item: unknown) => {
          if (!alvoWorkflow) return { ok: true, item };
          const resp = await fetch(`${supabaseUrl}/functions/v1/workflow-engine-v2`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: authHeader,
              apikey: supabaseKey,
            },
            body: JSON.stringify({
              workflow_id: alvoWorkflow,
              input: typeof item === 'string' ? item : JSON.stringify(item),
            }),
            signal: AbortSignal.timeout(180_000),
          });
          const body = await resp.json();
          if (!resp.ok) throw new Error(body?.error || `HTTP ${resp.status}`);
          return { ok: true, item: body?.output ?? body };
        };

        for (let i = 0; i < itens.length; i += tamanho) {
          const lote = itens.slice(i, i + tamanho);
          for (let j = 0; j < lote.length; j += concorrencia) {
            const fatia = lote.slice(j, j + concorrencia);
            const parciais = await Promise.all(
              fatia.map(async (item) => {
                try {
                  return await processar(item);
                } catch (e) {
                  const erro = (e as Error).message;
                  if (politica === 'fail_fast') throw new Error(`"${node.label}": ${erro}`);
                  return { ok: false, item, error: erro };
                }
              }),
            );
            for (const r of parciais) {
              if (r.ok) resultados.push(r.item);
              else falhas.push({ item: r.item, error: (r as { error: string }).error });
            }
          }
        }
        state._output = JSON.stringify({
          processed: resultados.length,
          failed: falhas.length,
          results: resultados,
          failures: falhas,
        });
        state[`${node.id}_output`] = state._output;
      } else if (node.type === 'sub_workflow') {
        const subId = node.config.workflow_id as string;
        if (!subId) throw new Error(`"${node.label}": workflow_id ausente`);
        const resp = await fetch(`${supabaseUrl}/functions/v1/workflow-engine-v2`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
            apikey: supabaseKey,
          },
          body: JSON.stringify({
            workflow_id: subId,
            input:
              node.config.pass_context === false
                ? ''
                : typeof state._output === 'string'
                  ? state._output
                  : JSON.stringify(state._output),
          }),
          signal: AbortSignal.timeout(180_000),
        });
        const subResult = await resp.json();
        state._output =
          typeof subResult?.output === 'string'
            ? subResult.output
            : JSON.stringify(subResult?.output ?? subResult);
        state[`${node.id}_output`] = state._output;
        totalCost += Number(subResult?.cost ?? 0) || 0;
      } else if (node.type === 'api_connector') {
        // A mesma execucao por MCP/http do no `tool`, com o resultado exposto
        // pelo conector externo. Reaproveita o caminho `tool`.
        state._output = await executarFerramentaExterna(node, state, {
          supabaseUrl,
          authHeader,
          supabaseKey,
          workspaceId,
          supabase,
          hfToken: Deno.env.get('HF_API_TOKEN'),
        });
        state[`${node.id}_output`] = state._output;
      } else if (node.type === 'loop') {
        // `for_each` apenas marca o item corrente; o motor segue pelas arestas
        // e o no de corpo e reexecutado ate `_iteration_count` estourar o
        // `max_iterations` do proprio no. Sem isso, `loop` caia no switch mudo
        // e o fluxo seguia adiante como se nao existisse.
        const maxIter = Math.max(1, (node.config.max_iterations as number) || 100);
        const idx = Number(state[`${node.id}_index`] ?? 0);
        let items: unknown[] = [];
        try {
          const parsed =
            typeof state._output === 'string' ? JSON.parse(state._output) : state._output;
          items = Array.isArray(parsed) ? parsed : [parsed];
        } catch {
          items = [state._output];
        }
        if (idx >= maxIter || items.length === 0) {
          state._output = JSON.stringify({ loop: 'exhausted', iterations: idx });
        } else {
          state[`${node.id}_index`] = idx + 1;
          state._output = JSON.stringify(items[idx % items.length]);
        }
        state[`${node.id}_output`] = state._output;
      } else if (node.type === 'smolagent_runtime') {
        const agentTask =
          (node.config.task as string) || (state._output as string) || state.input || '';
        const resp = await fetch(`${supabaseUrl}/functions/v1/smolagent-runtime`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
            apikey: supabaseKey,
          },
          body: JSON.stringify({
            action: node.config.tool_names ? 'run_with_tools' : 'run',
            task: agentTask,
            model: node.config.model || 'huggingface/Qwen/Qwen3-30B-A3B',
            max_steps: node.config.max_steps || 8,
            tool_names: node.config.tool_names,
          }),
          signal: AbortSignal.timeout(120000),
        });
        const agentResult = await resp.json();
        state._output = agentResult.answer || JSON.stringify(agentResult);
        state[`${node.id}_output`] = state._output;
        state[`${node.id}_steps`] = agentResult.steps;
        totalTokens += agentResult.total_tokens || 0;
        totalCost += agentResult.total_cost_usd || 0;
      }
    };

    if (streamRequested) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
          const send = (data: any) =>
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
          send({ event: 'run_start', run_id: runId });

          try {
            while (state._current_node && state._current_node !== '') {
              const node = graph.nodes.find((n) => n.id === state._current_node);
              if (!node || node.type === 'end') break;

              send({ event: 'node_start', node_id: node.id, label: node.label, type: node.type });

              // Cycle detection
              state._iteration_count[node.id] = (state._iteration_count[node.id] || 0) + 1;
              if (state._iteration_count[node.id] > MAX_ITERATIONS)
                throw new Error(`Cycle limit reached at "${node.label}"`);

              state._history.push(node.id);

              if (node.type === 'hitl_gate') {
                await supabase
                  .from('workflow_runs')
                  .update({
                    status: 'awaiting_approval',
                    current_step: stepsExecuted,
                    output: {
                      state,
                      pending_approval: {
                        node_id: node.id,
                        label: node.label,
                        context: (state._output as string)?.substring(0, 500),
                      },
                    },
                  })
                  .eq('id', runId);
                send({ event: 'hitl_paused', node_id: node.id });
                break;
              }

              await executeStep(node);

              send({ event: 'node_end', node_id: node.id, output: state._output });

              stepsExecuted++;
              await supabase
                .from('workflow_runs')
                .update({
                  current_step: stepsExecuted,
                  total_cost: totalCost,
                  total_tokens: totalTokens,
                  output: { state: { ...state, _history: state._history.slice(-20) } },
                })
                .eq('id', runId);

              // Resolve next node
              const outEdges = graph.edges.filter((e) => e.from === node.id);
              if (outEdges.length === 0) break;

              let nextNode: string | null = null;
              if (node.type === 'conditional') {
                for (const edge of outEdges) {
                  if (edge.condition && safeEvalCondition(edge.condition, state)) {
                    nextNode = edge.to;
                    break;
                  }
                }
                if (!nextNode) nextNode = outEdges.find((e) => !e.condition)?.to || outEdges[0].to;
              } else {
                nextNode = outEdges[0].to;
              }
              state._current_node = nextNode || '';
            }

            await supabase
              .from('workflow_runs')
              .update({ status: 'completed', finished_at: new Date().toISOString() })
              .eq('id', runId);
            send({ event: 'run_completed', output: state._output, cost: totalCost });
          } catch (e) {
            const errMsg = (e as Error).message;
            await supabase
              .from('workflow_runs')
              .update({ status: 'failed', error: errMsg })
              .eq('id', runId);
            send({ event: 'error', message: errMsg });
          } finally {
            controller.close();
          }
        },
      });
      return new Response(stream, {
        headers: { ...getCorsHeaders(req), 'Content-Type': 'text/event-stream' },
      });
    }

    // Standard execution for non-stream
    while (state._current_node && state._current_node !== '') {
      const node = graph.nodes.find((n) => n.id === state._current_node);
      if (!node || node.type === 'end') break;

      state._iteration_count[node.id] = (state._iteration_count[node.id] || 0) + 1;
      if (state._iteration_count[node.id] > MAX_ITERATIONS)
        return jsonResponse(req, { error: `Cycle limit reached at "${node.label}"` }, 400);

      state._history.push(node.id);

      if (node.type === 'hitl_gate') {
        await supabase
          .from('workflow_runs')
          .update({
            status: 'awaiting_approval',
            current_step: stepsExecuted,
            output: { state, pending_approval: { node_id: node.id, label: node.label } },
          })
          .eq('id', runId);
        return jsonResponse(req, { status: 'awaiting_approval', run_id: runId });
      }

      await executeStep(node);
      stepsExecuted++;

      const outEdges = graph.edges.filter((e) => e.from === node.id);
      if (outEdges.length === 0) break;

      let nextNode: string | null = null;
      if (node.type === 'conditional') {
        for (const edge of outEdges) {
          if (edge.condition && safeEvalCondition(edge.condition, state)) {
            nextNode = edge.to;
            break;
          }
        }
        if (!nextNode) nextNode = outEdges.find((e) => !e.condition)?.to || outEdges[0].to;
      } else {
        nextNode = outEdges[0].to;
      }
      state._current_node = nextNode || '';
    }

    await supabase
      .from('workflow_runs')
      .update({
        status: 'completed',
        finished_at: new Date().toISOString(),
        total_cost: totalCost,
        total_tokens: totalTokens,
      })
      .eq('id', runId);
    return jsonResponse(req, {
      status: 'completed',
      run_id: runId,
      output: state._output,
      cost: totalCost,
      tokens: totalTokens,
      stepsExecuted,
    });
  } catch (e) {
    console.error('workflow-engine-v2 error:', e);
    return jsonResponse(req, { error: 'Internal server error' }, 500);
  }
}));
