/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — DataHub MCP Server
 * ═══════════════════════════════════════════════════════════════
 * Exposes the DataHub (5 databases, 340+ tables, 920K+ records)
 * as an MCP server accessible by Claude Desktop, VS Code,
 * or any MCP client.
 *
 * MCP Resources: 12 entity types
 * MCP Tools: search_entities, get_entity_detail, run_query,
 *            get_stats, cross_reference, crm_* (CRM nativo do Fator X)
 *
 * Transport: Streamable HTTP (per MCP 2026 spec)
 * ═══════════════════════════════════════════════════════════════
 */

import { serveComTelemetria } from '../_shared/edgeTelemetry.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  handleCorsPreflight,
  getCorsHeaders,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
} from '../_shared/mod.ts';
import { DatahubMcpServerContracts } from '../_shared/contracts.ts';
import { formatZodErrors } from '../_shared/validation.ts';

// ═══ MCP Protocol Types ═══
interface JSONRPCRequest {
  jsonrpc: '2.0';
  id?: string | number;
  method: string;
  params?: Record<string, unknown>;
}

interface JSONRPCResponse {
  jsonrpc: '2.0';
  id?: string | number;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

// ═══ Entity Definitions ═══
interface EntidadeDatahub {
  name: string;
  table: string;
  /** Conexão do DataHub onde a tabela vive de verdade (ver CONNECTION_REGISTRY). */
  db: string;
  filter?: Record<string, boolean>;
}

const ENTITIES: EntidadeDatahub[] = [
  { name: 'Clientes', table: 'companies', db: 'bancodadosclientes', filter: { is_customer: true } },
  {
    name: 'Fornecedores',
    table: 'companies',
    db: 'bancodadosclientes',
    filter: { is_supplier: true },
  },
  { name: 'Produtos', table: 'products', db: 'supabase-fuchsia-kite' },
  { name: 'Contatos', table: 'contacts', db: 'bancodadosclientes' },
  { name: 'Colaboradores', table: 'profiles', db: 'gestao_time_promo' },
  { name: 'Departamentos', table: 'departments', db: 'gestao_time_promo' },
];

/**
 * Cadastros vivem em bancos de OUTROS sistemas. `createClient(SUPABASE_URL)`
 * aponta para o próprio Fator X, onde `companies`, `products` e `contacts` não
 * existem — era por isso que toda tool de entidade devolvia erro.
 *
 * Os nomes batem com o `CONNECTION_REGISTRY` da `datahub-query`, que é a fonte
 * única das conexões do DataHub. Só a origem é acessada; nada de escrita.
 */
const CONNECTION_REGISTRY: Record<string, { urlEnv: string; keyEnv: string }> = {
  bancodadosclientes: {
    urlEnv: 'DATAHUB_URL_BANCODADOSCLIENTES',
    keyEnv: 'DATAHUB_ANON_KEY_BANCODADOSCLIENTES',
  },
  'supabase-fuchsia-kite': {
    urlEnv: 'DATAHUB_URL_FUCHSIAKITE',
    keyEnv: 'DATAHUB_ANON_KEY_FUCHSIAKITE',
  },
  gestao_time_promo: { urlEnv: 'DATAHUB_URL_GESTAO', keyEnv: 'DATAHUB_ANON_KEY_GESTAO' },
};

function clientDaOrigem(db: string) {
  const reg = CONNECTION_REGISTRY[db];
  if (!reg) {
    throw new Error(
      `Conexão desconhecida: "${db}". Disponíveis: ${Object.keys(CONNECTION_REGISTRY).join(', ')}`,
    );
  }
  const url = Deno.env.get(reg.urlEnv);
  const key = Deno.env.get(reg.keyEnv);
  if (!url || !key) {
    throw new Error(`Conexão "${db}" sem credenciais: faltam ${reg.urlEnv} / ${reg.keyEnv}`);
  }
  return createClient(url, key);
}

/** Resultado de uma consulta já filtrada — o mínimo que os handlers consomem. */
interface ResultadoConsulta {
  data: Record<string, unknown>[] | null;
  error: { message: string } | null;
  count?: number | null;
}

interface ConsultaFiltravel {
  eq: (coluna: string, valor: boolean) => ConsultaFiltravel;
}

/**
 * Aplica o filtro declarado na entidade (ex.: `is_customer` em `companies`).
 * O builder do supabase-js tem tipo recursivo e não sobrevive a um genérico
 * (`TS2589`); por isso a entrada é `unknown` e a saída é o mínimo acima.
 */
function comFiltro(consulta: unknown, filtro?: Record<string, boolean>) {
  let q = consulta as ConsultaFiltravel;
  for (const [coluna, valor] of Object.entries(filtro ?? {})) q = q.eq(coluna, valor);
  return q as unknown as PromiseLike<ResultadoConsulta>;
}

// ═══ MCP Tools ═══
const MCP_TOOLS = [
  {
    name: 'search_entities',
    description:
      'Busca entidades no DataHub por nome, tipo ou filtro. Suporta: Clientes, Fornecedores, Produtos, Contatos, Colaboradores.',
    inputSchema: {
      type: 'object',
      properties: {
        entity_type: {
          type: 'string',
          description: 'Tipo: Clientes, Fornecedores, Produtos, Contatos, Colaboradores',
        },
        query: { type: 'string', description: 'Termo de busca (nome, email, SKU, etc.)' },
        limit: { type: 'number', description: 'Máximo de resultados (default: 10)' },
      },
      required: ['entity_type'],
    },
  },
  {
    name: 'get_entity_detail',
    description:
      'Retorna detalhes completos de uma entidade por ID, incluindo dados de múltiplos bancos.',
    inputSchema: {
      type: 'object',
      properties: {
        entity_type: { type: 'string' },
        entity_id: { type: 'string', description: 'UUID da entidade' },
      },
      required: ['entity_type', 'entity_id'],
    },
  },
  {
    name: 'run_query',
    description: 'Executa query SQL segura contra uma tabela do DataHub. Apenas SELECT permitido.',
    inputSchema: {
      type: 'object',
      properties: {
        table: { type: 'string', description: 'Nome da tabela' },
        select: { type: 'string', description: 'Campos (default: *)' },
        filters: { type: 'object', description: 'Filtros key=value' },
        limit: { type: 'number', description: 'Limite (default: 20, max: 100)' },
      },
      required: ['table'],
    },
  },
  {
    name: 'get_stats',
    description: 'Retorna estatísticas de uma entidade: contagem total, último registro, etc.',
    inputSchema: {
      type: 'object',
      properties: {
        entity_type: { type: 'string' },
      },
      required: ['entity_type'],
    },
  },
  {
    name: 'cross_reference',
    description:
      'Cruza dados entre bancos. Ex: encontrar colaboradores que são também contatos no CRM.',
    inputSchema: {
      type: 'object',
      properties: {
        source_entity: { type: 'string' },
        target_entity: { type: 'string' },
        match_field: { type: 'string', description: 'Campo para match (email, cnpj, nome)' },
      },
      required: ['source_entity', 'target_entity'],
    },
  },
  {
    name: 'crm_list_deals',
    description:
      'Lista negocios do CRM nativo do Fator X, com o nome do estagio e da empresa. ' +
      'Filtra por status, pipeline e busca textual. Escopado pelo workspace do chamador.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: { type: 'string', description: 'UUID do workspace' },
        status: { type: 'string', description: 'open, won ou lost' },
        pipeline_id: { type: 'string', description: 'UUID do pipeline' },
        query: { type: 'string', description: 'Busca no titulo do negocio' },
        limit: { type: 'number', description: 'Maximo de resultados (default: 20, max: 100)' },
      },
      required: ['workspace_id'],
    },
  },
  {
    name: 'crm_search',
    description:
      'Busca negocios, contatos, empresas e tarefas do CRM nativo por texto. ' +
      'Devolve os quatro grupos; grupo vazio quando nada casa.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: { type: 'string', description: 'UUID do workspace' },
        query: { type: 'string', description: 'Texto para buscar' },
        limit: { type: 'number', description: 'Maximo por grupo (default: 10, max: 50)' },
      },
      required: ['workspace_id', 'query'],
    },
  },
  {
    name: 'crm_pipeline_summary',
    description: 'Resumo do funil: total e valor por estagio, separado em aberto, ganho e perdido.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: { type: 'string', description: 'UUID do workspace' },
        pipeline_id: { type: 'string', description: 'UUID do pipeline (default: o padrao)' },
      },
      required: ['workspace_id'],
    },
  },
  {
    name: 'crm_create_deal',
    description: 'Cria um negocio no CRM nativo. Estagio, empresa e contato sao opcionais.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: { type: 'string', description: 'UUID do workspace' },
        title: { type: 'string', description: 'Titulo do negocio' },
        amount: { type: 'number', description: 'Valor em reais' },
        pipeline_id: { type: 'string' },
        stage_id: { type: 'string' },
        company_id: { type: 'string' },
        contact_id: { type: 'string' },
        expected_close_at: { type: 'string', description: 'Data ISO de previsao de fechamento' },
      },
      required: ['workspace_id', 'title'],
    },
  },
  {
    name: 'crm_create_task',
    description:
      'Cria uma tarefa ligada a um negocio, contato ou empresa. A tabela propria e ' +
      'crm_tasks; a atividade de tipo task em crm_activities registra o historico.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: { type: 'string', description: 'UUID do workspace' },
        title: { type: 'string', description: 'O que precisa ser feito' },
        due_at: { type: 'string', description: 'Prazo em ISO 8601' },
        priority: { type: 'string', description: 'low, normal, high ou urgent' },
        deal_id: { type: 'string' },
        contact_id: { type: 'string' },
        company_id: { type: 'string' },
        assignee_id: { type: 'string', description: 'UUID do responsavel' },
      },
      required: ['workspace_id', 'title'],
    },
  },
  {
    name: 'crm_list_tasks',
    description: 'Lista tarefas do workspace, com filtro por status, prazo e vinculo.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: { type: 'string', description: 'UUID do workspace' },
        status: { type: 'string', description: 'open, done ou cancelled' },
        deal_id: { type: 'string' },
        overdue: { type: 'boolean', description: 'Somente tarefas abertas com prazo vencido' },
        limit: { type: 'number', description: 'Maximo de resultados (default: 20, max: 100)' },
      },
      required: ['workspace_id'],
    },
  },
];

// ═══ MCP Resources ═══
const MCP_RESOURCES = ENTITIES.map((e) => ({
  uri: `nexus://datahub/${e.name.toLowerCase()}`,
  name: e.name,
  description: `Dados de ${e.name} do DataHub Promo Brindes`,
  mimeType: 'application/json',
}));

const CAMPOS_SENSIVEIS = new Set(['cpf', 'salario', 'conta_bancaria', 'pix']);

function semSensiveis(linhas: unknown): Record<string, unknown>[] {
  return ((linhas ?? []) as Record<string, unknown>[]).map((linha) =>
    Object.fromEntries(Object.entries(linha).filter(([campo]) => !CAMPOS_SENSIVEIS.has(campo))),
  );
}

// ═══ Tool Execution ═══
// --- CRM nativo (substitui as ferramentas de CRM que vinham do MCP do Bitrix24) ---
/**
 * Workspace do chamador, carimbado no request. O CRM vive no proprio Fator X e
 * as policies de `crm_*` recortam por `get_user_workspace_ids(auth.uid())`.
 * Usar o JWT do chamador (e nao o service_role) faz a RLS ser a barreira: mesmo
 * que alguem informe o `workspace_id` de outro workspace, o banco devolve vazio.
 */
let jwtDoChamador: string | null = null;

function clienteCrm() {
  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !anon || !jwtDoChamador) {
    throw new Error(
      'CRM indisponivel: chamador sem JWT de usuario (service_role nao tem workspace).',
    );
  }
  return createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${jwtDoChamador}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const STATUS_DE_TAREFA = new Set(['open', 'done', 'cancelled']);
const PRIORIDADES_DE_TAREFA = new Set(['low', 'normal', 'high', 'urgent']);
const STATUS_DE_NEGOCIO = new Set(['open', 'won', 'lost']);

/** Limite numerico saneado: nunca NaN, nunca acima do teto. */
function limitar(valor: unknown, teto = 100, padrao = 20) {
  const n = Number(valor);
  if (!Number.isFinite(n) || n <= 0) return padrao;
  return Math.min(Math.trunc(n), teto);
}

/** Texto livre: vazio vira `null` e aspas/separadores do filtro sao neutralizados. */
function textoLimpo(valor: unknown, max = 500): string | null {
  if (valor === undefined || valor === null) return null;
  const limpo = String(valor)
    .replace(/[,()"\\]/g, ' ')
    .trim()
    .slice(0, max);
  return limpo || null;
}

function uuidOuNulo(valor: unknown): string | null {
  const v = typeof valor === 'string' ? valor.trim() : '';
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null;
}

async function crmListDeals(args: Record<string, unknown>) {
  const workspaceId = uuidOuNulo(args.workspace_id);
  if (!workspaceId) return { error: 'workspace_id precisa ser um UUID.' };
  const status = textoLimpo(args.status, 20);
  if (status && !STATUS_DE_NEGOCIO.has(status)) {
    return { error: `status invalido: use ${[...STATUS_DE_NEGOCIO].join(', ')}.` };
  }
  const pipelineId = uuidOuNulo(args.pipeline_id);
  const termo = textoLimpo(args.query, 120);

  let q = clienteCrm()
    .from('crm_deals')
    .select(
      'id,title,amount,currency,status,lead_score,expected_close_at,closed_at,' +
        'last_activity_at,created_at,updated_at,pipeline_id,stage_id,company_id,contact_id,' +
        'crm_stages(name,is_won,is_lost),crm_companies(name)',
    )
    .eq('workspace_id', workspaceId)
    .is('deleted_at', null)
    .order('last_activity_at', { ascending: false, nullsFirst: false })
    .limit(limitar(args.limit));
  if (status) q = q.eq('status', status);
  if (pipelineId) q = q.eq('pipeline_id', pipelineId);
  if (termo) q = q.ilike('title', `%${termo}%`);

  const { data, error } = await q;
  if (error) return { error: error.message };
  return { deals: semSensiveis(data), count: data?.length ?? 0, workspace_id: workspaceId };
}

async function crmSearch(args: Record<string, unknown>) {
  const workspaceId = uuidOuNulo(args.workspace_id);
  if (!workspaceId) return { error: 'workspace_id precisa ser um UUID.' };
  const termo = textoLimpo(args.query, 120);
  if (!termo) return { error: 'query nao pode ser vazia.' };
  const teto = limitar(args.limit, 50, 10);
  const db = clienteCrm();
  const padrao = `%${termo}%`;

  const [negocios, contatos, empresas, tarefas] = await Promise.all([
    db
      .from('crm_deals')
      .select('id,title,amount,currency,status,stage_id,last_activity_at')
      .eq('workspace_id', workspaceId)
      .is('deleted_at', null)
      .ilike('title', padrao)
      .limit(teto),
    db
      .from('crm_contacts')
      .select('id,full_name,email,phone,job_title,company_id,opted_out')
      .eq('workspace_id', workspaceId)
      .is('deleted_at', null)
      .or(`full_name.ilike.${padrao},email.ilike.${padrao},phone.ilike.${padrao}`)
      .limit(teto),
    db
      .from('crm_companies')
      .select('id,name,domain,industry,size_band,icp_score')
      .eq('workspace_id', workspaceId)
      .is('deleted_at', null)
      .or(`name.ilike.${padrao},domain.ilike.${padrao}`)
      .limit(teto),
    db
      .from('crm_tasks')
      .select('id,title,status,priority,due_at,deal_id,contact_id,company_id')
      .eq('workspace_id', workspaceId)
      .is('deleted_at', null)
      .ilike('title', padrao)
      .limit(teto),
  ]);

  const falhas = [negocios, contatos, empresas, tarefas]
    .map((r) => r.error?.message)
    .filter((m): m is string => Boolean(m));
  if (falhas.length > 0) return { error: falhas.join('; ') };

  return {
    query: termo,
    deals: negocios.data ?? [],
    contacts: semSensiveis(contatos.data),
    companies: empresas.data ?? [],
    tasks: tarefas.data ?? [],
  };
}

async function crmPipelineSummary(args: Record<string, unknown>) {
  const workspaceId = uuidOuNulo(args.workspace_id);
  if (!workspaceId) return { error: 'workspace_id precisa ser um UUID.' };
  const pipelineId = uuidOuNulo(args.pipeline_id);
  const db = clienteCrm();

  let pipeline = pipelineId;
  if (!pipeline) {
    const { data: padrao, error: erroPadrao } = await db
      .from('crm_pipelines')
      .select('id,name')
      .eq('workspace_id', workspaceId)
      .is('deleted_at', null)
      .order('is_default', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (erroPadrao) return { error: erroPadrao.message };
    if (!padrao) return { error: 'Workspace sem pipeline: crie um funil antes de resumir.' };
    pipeline = padrao.id as string;
  }

  const { data: estagios, error: erroEstagios } = await db
    .from('crm_stages')
    .select('id,name,position,is_won,is_lost')
    .eq('workspace_id', workspaceId)
    .eq('pipeline_id', pipeline)
    .is('deleted_at', null)
    .order('position', { ascending: true });
  if (erroEstagios) return { error: erroEstagios.message };

  const { data: negocios, error: erroNegocios } = await db
    .from('crm_deals')
    .select('amount,status,stage_id,currency')
    .eq('workspace_id', workspaceId)
    .eq('pipeline_id', pipeline)
    .is('deleted_at', null);
  if (erroNegocios) return { error: erroNegocios.message };

  const porStatus: Record<string, number> = { open: 0, won: 0, lost: 0 };
  const porEstagio = new Map<string, { total: number; valor: number }>();
  let valorTotal = 0;
  for (const negocio of negocios ?? []) {
    const valor = Number(negocio.amount ?? 0);
    valorTotal += valor;
    const status = String(negocio.status);
    porStatus[status] = (porStatus[status] ?? 0) + 1;
    const chave = String(negocio.stage_id ?? 'sem_estagio');
    const atual = porEstagio.get(chave) ?? { total: 0, valor: 0 };
    porEstagio.set(chave, { total: atual.total + 1, valor: atual.valor + valor });
  }

  return {
    pipeline_id: pipeline,
    deals_total: negocios?.length ?? 0,
    amount_total: valorTotal,
    currency: negocios?.[0]?.currency ?? 'BRL',
    by_status: porStatus,
    by_stage: (estagios ?? []).map((estagio) => ({
      stage_id: estagio.id,
      name: estagio.name,
      is_won: estagio.is_won,
      is_lost: estagio.is_lost,
      ...(porEstagio.get(String(estagio.id)) ?? { total: 0, valor: 0 }),
    })),
  };
}

async function crmCreateDeal(args: Record<string, unknown>) {
  const workspaceId = uuidOuNulo(args.workspace_id);
  if (!workspaceId) return { error: 'workspace_id precisa ser um UUID.' };
  const titulo = textoLimpo(args.title, 300);
  if (!titulo) return { error: 'title e obrigatorio.' };
  const valor = Number(args.amount ?? 0);
  if (!Number.isFinite(valor) || valor < 0) return { error: 'amount precisa ser numero >= 0.' };

  const registro: Record<string, unknown> = {
    workspace_id: workspaceId,
    title: titulo,
    amount: valor,
    status: 'open',
  };
  for (const campo of ['pipeline_id', 'stage_id', 'company_id', 'contact_id'] as const) {
    const alvo = uuidOuNulo(args[campo]);
    if (alvo) registro[campo] = alvo;
  }
  const previsao = textoLimpo(args.expected_close_at, 40);
  if (previsao) {
    const data = new Date(previsao);
    if (Number.isNaN(data.getTime())) return { error: 'expected_close_at nao e uma data valida.' };
    registro.expected_close_at = data.toISOString();
  }

  const { data, error } = await clienteCrm()
    .from('crm_deals')
    .insert(registro)
    .select('*')
    .single();
  if (error) return { error: error.message };
  return { deal: data };
}

async function crmCreateTask(args: Record<string, unknown>) {
  const workspaceId = uuidOuNulo(args.workspace_id);
  if (!workspaceId) return { error: 'workspace_id precisa ser um UUID.' };
  const titulo = textoLimpo(args.title, 300);
  if (!titulo) return { error: 'title e obrigatorio.' };
  const prioridade = textoLimpo(args.priority, 20) ?? 'normal';
  if (!PRIORIDADES_DE_TAREFA.has(prioridade)) {
    return { error: `priority invalida: use ${[...PRIORIDADES_DE_TAREFA].join(', ')}.` };
  }

  const registro: Record<string, unknown> = {
    workspace_id: workspaceId,
    title: titulo,
    status: 'open',
    priority: prioridade,
  };
  for (const campo of ['deal_id', 'contact_id', 'company_id', 'assignee_id'] as const) {
    const alvo = uuidOuNulo(args[campo]);
    if (alvo) registro[campo] = alvo;
  }
  const prazo = textoLimpo(args.due_at, 40);
  if (prazo) {
    const data = new Date(prazo);
    if (Number.isNaN(data.getTime())) return { error: 'due_at nao e uma data valida.' };
    registro.due_at = data.toISOString();
  }

  const db = clienteCrm();
  const { data, error } = await db.from('crm_tasks').insert(registro).select('*').single();
  if (error) return { error: error.message };

  // A trilha de atividade e o que a linha do tempo do negocio le; sem ela a
  // tarefa existiria no banco mas sumiria da tela.
  const { error: erroAtividade } = await db.from('crm_activities').insert({
    workspace_id: workspaceId,
    deal_id: registro.deal_id ?? null,
    contact_id: registro.contact_id ?? null,
    company_id: registro.company_id ?? null,
    activity_type: 'task',
    source: 'mcp',
    body: titulo,
    metadata: { task_id: (data as Record<string, unknown>).id, due_at: registro.due_at ?? null },
  });
  if (erroAtividade) {
    return { task: data, warning: `tarefa criada, historico falhou: ${erroAtividade.message}` };
  }
  return { task: data };
}

async function crmListTasks(args: Record<string, unknown>) {
  const workspaceId = uuidOuNulo(args.workspace_id);
  if (!workspaceId) return { error: 'workspace_id precisa ser um UUID.' };
  const status = textoLimpo(args.status, 20);
  if (status && !STATUS_DE_TAREFA.has(status)) {
    return { error: `status invalido: use ${[...STATUS_DE_TAREFA].join(', ')}.` };
  }
  const dealId = uuidOuNulo(args.deal_id);

  let q = clienteCrm()
    .from('crm_tasks')
    .select(
      'id,title,status,priority,due_at,completed_at,deal_id,contact_id,company_id,assignee_id,created_at',
    )
    .eq('workspace_id', workspaceId)
    .is('deleted_at', null)
    .order('due_at', { ascending: true, nullsFirst: false })
    .limit(limitar(args.limit));
  if (status) q = q.eq('status', status);
  if (dealId) q = q.eq('deal_id', dealId);
  if (args.overdue === true) {
    q = q.eq('status', 'open').lt('due_at', new Date().toISOString());
  }

  const { data, error } = await q;
  if (error) return { error: error.message };
  return { tasks: data ?? [], count: data?.length ?? 0, workspace_id: workspaceId };
}

async function executeTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case 'search_entities': {
      const entityType = String(args.entity_type || '');
      // Vírgula, parênteses e aspas mudariam a expressão do .or().
      const query = String(args.query || '').replace(/[,()"\\]/g, ' ');
      const limit = Math.min(Number(args.limit) || 10, 100);

      const entity = ENTITIES.find((e) => e.name.toLowerCase() === entityType.toLowerCase());
      if (!entity)
        return {
          error: `Unknown entity type: ${entityType}. Available: ${ENTITIES.map((e) => e.name).join(', ')}`,
        };

      let dbQuery = clientDaOrigem(entity.db).from(entity.table).select('*').limit(limit);

      if (query) {
        dbQuery = dbQuery.or(
          `name.ilike.%${query}%,email.ilike.%${query}%,razao_social.ilike.%${query}%`,
        );
      }

      const { data, error } = await comFiltro(dbQuery, entity.filter);
      if (error) return { error: error.message };
      return { results: semSensiveis(data), count: data?.length || 0, entity_type: entityType };
    }

    case 'get_entity_detail': {
      const entityType = String(args.entity_type || '');
      const entityId = String(args.entity_id || '');

      const entity = ENTITIES.find((e) => e.name.toLowerCase() === entityType.toLowerCase());
      if (!entity) return { error: `Unknown entity type` };

      const { data, error } = await clientDaOrigem(entity.db)
        .from(entity.table)
        .select('*')
        .eq('id', entityId)
        .single();
      if (error) return { error: error.message };
      return semSensiveis([data])[0];
    }

    case 'get_stats': {
      const entityType = String(args.entity_type || '');
      const entity = ENTITIES.find((e) => e.name.toLowerCase() === entityType.toLowerCase());
      if (!entity) return { error: `Unknown entity type` };

      // Clientes e Fornecedores são a mesma tabela recortada por flag: sem o
      // filtro os dois reportavam o total inteiro de `companies`.
      const { count, error } = await comFiltro(
        clientDaOrigem(entity.db).from(entity.table).select('*', { count: 'exact', head: true }),
        entity.filter,
      );
      if (error) return { error: error.message };
      return { entity_type: entityType, total_records: count || 0 };
    }

    case 'run_query': {
      // Sem esta allowlist qualquer usuario autenticado lia qualquer tabela com
      // service_role, incluindo workspace_secrets e managed_secrets. A lista
      // segue as tabelas que o DataHub declara (ENTITIES) e a origem de cada uma.
      const table = String(args.table || '');
      const dbInformado = String(args.db || '');
      const candidatas = ENTITIES.filter(
        (e) => e.table === table && (!dbInformado || e.db === dbInformado),
      );
      if (candidatas.length === 0) {
        const allowedTables = [...new Set(ENTITIES.map((e) => `${e.db}.${e.table}`))];
        return {
          error: `Table not allowed: ${dbInformado ? `${dbInformado}.` : ''}${table}. Allowed: ${allowedTables.join(', ')}`,
        };
      }
      const origem = dbInformado ? dbInformado : candidatas[0].db;
      const selectFields = String(args.select || '*');
      // Só nomes de coluna: `select` livre permitiria embutir tabelas fora da allowlist.
      if (selectFields !== '*' && !/^\s*\w+(\s*,\s*\w+)*\s*$/.test(selectFields)) {
        return { error: 'select aceita apenas nomes de coluna separados por vírgula' };
      }
      const limit = Math.min(Number(args.limit) || 20, 100);

      let dbQuery = clientDaOrigem(origem).from(table).select(selectFields).limit(limit);

      if (args.filters && typeof args.filters === 'object') {
        for (const [key, val] of Object.entries(args.filters as Record<string, unknown>)) {
          dbQuery = dbQuery.eq(key, val);
        }
      }

      const { data, error } = await dbQuery;
      if (error) return { error: error.message };
      return { data: semSensiveis(data), count: data?.length || 0 };
    }

    case 'cross_reference': {
      return {
        message: 'Cross-reference requires DataHub query engine. Use datahub-query Edge Function.',
      };
    }

    case 'crm_list_deals':
      return crmListDeals(args);

    case 'crm_search':
      return crmSearch(args);

    case 'crm_pipeline_summary':
      return crmPipelineSummary(args);

    case 'crm_create_deal':
      return crmCreateDeal(args);

    case 'crm_create_task':
      return crmCreateTask(args);

    case 'crm_list_tasks':
      return crmListTasks(args);

    default:
      return { error: `Unknown tool: ${name}` };
  }
}

// ═══ MCP Request Handler ═══
async function handleMCPRequest(request: JSONRPCRequest): Promise<JSONRPCResponse> {
  const { method, params, id } = request;

  switch (method) {
    case 'initialize':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          serverInfo: {
            name: 'Nexus DataHub MCP Server',
            version: '1.0.0',
          },
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
          },
        },
      };

    case 'notifications/initialized':
      return { jsonrpc: '2.0', id }; // acknowledgement

    case 'tools/list':
      return {
        jsonrpc: '2.0',
        id,
        result: { tools: MCP_TOOLS },
      };

    case 'resources/list':
      return {
        jsonrpc: '2.0',
        id,
        result: { resources: MCP_RESOURCES },
      };

    case 'resources/read': {
      const uri = String((params as Record<string, unknown>)?.uri ?? '');
      const alvo = MCP_RESOURCES.find((r) => r.uri === uri);
      if (!alvo) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32002, message: `Resource not found: ${uri}` },
        };
      }
      const entidade = ENTITIES.find((e) => e.name === alvo.name)!;
      try {
        const { data, error } = await comFiltro(
          clientDaOrigem(entidade.db).from(entidade.table).select('*').limit(20),
          entidade.filter,
        );
        if (error) return { jsonrpc: '2.0', id, error: { code: -32603, message: error.message } };
        return {
          jsonrpc: '2.0',
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: alvo.mimeType,
                text: JSON.stringify(
                  { entity: alvo.name, origem: entidade.db, amostra: 20, records: data ?? [] },
                  null,
                  2,
                ),
              },
            ],
          },
        };
      } catch (e) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32603, message: e instanceof Error ? e.message : String(e) },
        };
      }
    }

    case 'tools/call': {
      const toolName = (params as Record<string, unknown>)?.name as string;
      const toolArgs =
        ((params as Record<string, unknown>)?.arguments as Record<string, unknown>) || {};

      // Origem fora do ar ou sem credencial é falha da tool, não erro de parse:
      // o cliente MCP precisa de `isError` para tratar como falha.
      try {
        const resultado = await executeTool(toolName, toolArgs);
        return {
          jsonrpc: '2.0',
          id,
          result: { content: [{ type: 'text', text: JSON.stringify(resultado, null, 2) }] },
        };
      } catch (e) {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }),
              },
            ],
            isError: true,
          },
        };
      }
    }

    default:
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      };
  }
}

// ═══ HTTP Server ═══
serveComTelemetria('datahub-mcp-server', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  const cors = getCorsHeaders(req);

  // Require Authorization — MCP clients must present service_role key or user JWT
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response(
      JSON.stringify({ jsonrpc: '2.0', error: { code: -32001, message: 'Unauthorized' } }),
      { status: 401, headers: { ...cors, 'Content-Type': 'application/json' } },
    );
  }
  const token = authHeader.slice(7);
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  let authorized = false;
  if (token === serviceKey) {
    authorized = true;
  } else {
    const { createClient: mkClient } = await import('https://esm.sh/@supabase/supabase-js@2.49.4');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const caller = mkClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const {
      data: { user },
    } = await caller.auth.getUser();
    // As ferramentas leem os bancos de origem, sem recorte por workspace: só
    // administrador da plataforma. Erro na conferência nega.
    if (user) {
      const { data: ehAdmin, error: erroAdmin } = await caller.rpc('is_platform_admin', {
        _user_id: user.id,
      });
      if (erroAdmin) console.error('datahub-mcp-server is_platform_admin:', erroAdmin.message);
      authorized = !erroAdmin && ehAdmin === true;
    }
  }
  if (!authorized) {
    return new Response(
      JSON.stringify({ jsonrpc: '2.0', error: { code: -32001, message: 'Unauthorized' } }),
      { status: 401, headers: { ...cors, 'Content-Type': 'application/json' } },
    );
  }

  // As tools de CRM leem o Fator X com o JWT do chamador, para a RLS recortar
  // por workspace. service_role nao tem workspace: as tools recusam.
  jwtDoChamador = token === serviceKey ? null : token;

  // Rate limiting
  const identifier = getRateLimitIdentifier(req);
  const rateCheck = checkRateLimit(identifier, RATE_LIMITS.datahub ?? RATE_LIMITS.standard);
  if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, cors);

  try {
    // Exceção deliberada ao envelope 422 canônico: o corpo de erro aqui é ditado pelo
    // JSON-RPC 2.0, que o cliente MCP desserializa por `error.code`. Trocar por
    // `{ error, code, message, fields[] }` quebraria o protocolo, não só a conveniência.
    // O que o contrato traz é o schema versionado e a lista completa de campos em `data`,
    // no lugar do `fieldErrors` do Zod. Registrado em scripts/ci/check-edge-validation.mjs.
    const rawBody = await req.json().catch(() => null);
    const versao = req.headers.get('x-api-version') ?? 'v1';
    const contrato = DatahubMcpServerContracts[versao as keyof typeof DatahubMcpServerContracts];
    if (!contrato) {
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          error: {
            code: -32600,
            message: 'Unsupported API version',
            data: { 'x-api-version': versao },
          },
        }),
        { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } },
      );
    }
    const parsedBody = contrato.safeParse(rawBody);
    if (!parsedBody.success) {
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          error: {
            code: -32600,
            message: 'Payload inválido',
            data: { fields: formatZodErrors(parsedBody.error) },
          },
        }),
        { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } },
      );
    }
    const body = parsedBody.data as JSONRPCRequest;

    const response = await handleMCPRequest(body);

    return new Response(JSON.stringify(response), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        error: { code: -32700, message: error instanceof Error ? error.message : 'Parse error' },
      }),
      {
        status: 400,
        headers: { ...cors, 'Content-Type': 'application/json' },
      },
    );
  }
});
