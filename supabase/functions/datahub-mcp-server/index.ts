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
 *            get_stats, cross_reference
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
  constantTimeEqual,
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
        match_field: {
          type: 'string',
          description: 'Campo para match: email (padrão), cnpj, phone ou nome',
        },
      },
      required: ['source_entity', 'target_entity'],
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

// ═══ Cruzamento entre bancos ═══
/** Nomes que cada chave tem nas tabelas de origem; vale o primeiro que a tabela tiver. */
const COLUNAS_DE_CRUZAMENTO: Record<string, readonly string[]> = {
  email: ['email', 'email_corporativo', 'work_email'],
  cnpj: ['cnpj'],
  phone: ['phone', 'telefone', 'celular'],
  nome: ['name', 'nome', 'full_name', 'nome_completo', 'razao_social'],
};
const MAX_CRUZAMENTO = 1000;
const LOTE_CRUZAMENTO = 100;

async function colunaDaChave(entity: EntidadeDatahub, campo: string): Promise<string | null> {
  const { data, error } = await clientDaOrigem(entity.db).from(entity.table).select('*').limit(1);
  if (error) throw new Error(`${entity.name}: ${error.message}`);
  const linha = (data?.[0] ?? {}) as Record<string, unknown>;
  return COLUNAS_DE_CRUZAMENTO[campo].find((c) => c in linha) ?? null;
}

/** Registros que têm a mesma chave nas duas entidades. Compara o valor como está gravado. */
async function cruzar(args: Record<string, unknown>): Promise<unknown> {
  const achar = (nome: unknown) =>
    ENTITIES.find((e) => e.name.toLowerCase() === String(nome ?? '').toLowerCase());
  const origem = achar(args.source_entity);
  const destino = achar(args.target_entity);
  if (!origem || !destino) {
    return { error: `Unknown entity type. Available: ${ENTITIES.map((e) => e.name).join(', ')}` };
  }
  const campo = String(args.match_field || 'email').toLowerCase();
  if (!(campo in COLUNAS_DE_CRUZAMENTO)) {
    return { error: `match_field aceita: ${Object.keys(COLUNAS_DE_CRUZAMENTO).join(', ')}` };
  }
  const colunaOrigem = await colunaDaChave(origem, campo);
  const colunaDestino = await colunaDaChave(destino, campo);
  if (!colunaOrigem || !colunaDestino) {
    const sem = colunaOrigem ? destino.name : origem.name;
    return { error: `${sem} não tem coluna de ${campo}, ou está sem registros` };
  }

  const lidos = await comFiltro(
    clientDaOrigem(origem.db)
      .from(origem.table)
      .select(`id, ${colunaOrigem}`)
      .not(colunaOrigem, 'is', null)
      .order('id')
      .limit(MAX_CRUZAMENTO),
    origem.filter,
  );
  if (lidos.error) return { error: `${origem.name}: ${lidos.error.message}` };
  const idsPorValor = new Map<string, unknown[]>();
  for (const linha of lidos.data ?? []) {
    const valor = String(linha[colunaOrigem] ?? '').trim();
    if (valor) idsPorValor.set(valor, [...(idsPorValor.get(valor) ?? []), linha.id]);
  }

  const matches: Array<{ value: string; source_ids: unknown[]; target_id: unknown }> = [];
  const valores = [...idsPorValor.keys()];
  for (let i = 0; i < valores.length; i += LOTE_CRUZAMENTO) {
    const { data, error } = await comFiltro(
      clientDaOrigem(destino.db)
        .from(destino.table)
        .select(`id, ${colunaDestino}`)
        .in(colunaDestino, valores.slice(i, i + LOTE_CRUZAMENTO)),
      destino.filter,
    );
    if (error) return { error: `${destino.name}: ${error.message}` };
    for (const linha of data ?? []) {
      const value = String(linha[colunaDestino] ?? '').trim();
      matches.push({ value, source_ids: idsPorValor.get(value) ?? [], target_id: linha.id });
    }
  }
  const conferidos = lidos.data?.length ?? 0;
  return {
    source_entity: origem.name,
    target_entity: destino.name,
    match_field: campo,
    matches,
    count: matches.length,
    source_checked: conferidos,
    // O teto foi atingido: pode haver correspondência fora do que foi conferido.
    truncated: conferidos >= MAX_CRUZAMENTO,
  };
}

// ═══ Tool Execution ═══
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

    case 'cross_reference':
      return cruzar(args);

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
  let userId: string | null = null;
  if (constantTimeEqual(token, serviceKey)) {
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
      userId = user.id;
    }
  }
  if (!authorized) {
    return new Response(
      JSON.stringify({ jsonrpc: '2.0', error: { code: -32001, message: 'Unauthorized' } }),
      { status: 401, headers: { ...cors, 'Content-Type': 'application/json' } },
    );
  }

  // Rate limiting
  const identifier = getRateLimitIdentifier(req, userId);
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
    const contrato =
      DatahubMcpServerContracts[versao as keyof typeof DatahubMcpServerContracts];
    if (!contrato) {
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          error: { code: -32600, message: 'Unsupported API version', data: { 'x-api-version': versao } },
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
