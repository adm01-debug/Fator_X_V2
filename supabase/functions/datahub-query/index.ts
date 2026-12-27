import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { fetchComDisjuntor } from '../_shared/circuitBreaker.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  getCorsHeaders,
  handleCorsPreflight,
  requireEnv,
  authenticateRequest,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  parseBody,
} from '../_shared/mod.ts';
import { limitePedido, motivoDoExecSql, tipoDeChave, vereditoDoSql } from './guardas.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { DatahubQueryContracts } from '../_shared/contracts.ts';

const encoder = new TextEncoder();

function sseEvent(event: string, data: unknown) {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/* ── Connection registry ──────────────────────────────── */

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
  backupgiftstore: { urlEnv: 'DATAHUB_URL_BACKUP', keyEnv: 'DATAHUB_ANON_KEY_BACKUP' },
};

function getExternalClient(connectionId: string) {
  const reg = CONNECTION_REGISTRY[connectionId];
  if (!reg) throw new Error(`Unknown connection: ${connectionId}`);
  const url = Deno.env.get(reg.urlEnv);
  const key = Deno.env.get(reg.keyEnv);
  if (!url || !key)
    throw new Error(
      `Missing env vars for connection "${connectionId}": ${reg.urlEnv} / ${reg.keyEnv}`,
    );
  // Origem fora do ar não segura cada tela no tempo limite: depois de cinco falhas, pausa.
  return createClient(url, key, {
    global: { fetch: fetchComDisjuntor(`datahub:${connectionId}`) },
  });
}

/**
 * SQL fixo desta edge na origem. A função dos projetos é `exec_sql(query text)`; mandar
 * `{ sql }` dava PGRST202 sempre. O nome antigo fica de reserva para origem que ainda o use.
 * Não use com texto do usuário: `vereditoDoSql` não barra função que grava dentro do SELECT.
 */
async function rodarExecSql(client: ReturnType<typeof getExternalClient>, sql: string) {
  const resp = await client.rpc('exec_sql', { query: sql });
  if (resp.error?.code !== 'PGRST202') return resp;
  const antigo = await client.rpc('exec_sql', { sql });
  return antigo.error?.code === 'PGRST202' ? resp : antigo;
}

/* ── Resumo institucional do Singu ────────────────────── */

/**
 * Totais de cliente/fornecedor/transportadora ativos e as regras de `config_regras_negocio`
 * vêm de uma RPC do Singu (`bancodadosclientes`) que devolve só números e uma lista fixa de
 * chaves, sem abrir o cadastro à chave anon. Cache de 60 s por isolate: a aba Fatos dispara
 * `list_entities` e `read_config` em paralelo e assim a função roda uma vez só.
 */
const RESUMO_SINGU_TTL_MS = 60_000;
const ENTIDADES_DO_RESUMO: Record<
  string,
  'clientes_ativos' | 'fornecedores_ativos' | 'transportadoras_ativas'
> = {
  cliente: 'clientes_ativos',
  fornecedor: 'fornecedores_ativos',
  transportadora: 'transportadoras_ativas',
};
type ResumoSingu = {
  versao: number;
  clientes_ativos: number;
  fornecedores_ativos: number;
  transportadoras_ativas: number;
  regras: Record<string, { valor: string; descricao: string | null }>;
};
let resumoCache: { expira: number; dados: ResumoSingu } | null = null;
// Leitura em andamento: as duas ações paralelas da aba esperam a mesma chamada ao Singu.
let resumoEmVoo: Promise<ResumoSingu> | null = null;

function motivoResumo(e: { code?: string; message?: string; name?: string }): string {
  if (e.code === 'PGRST202')
    return 'Função fator_x_resumo_institucional ausente no Singu (migration não aplicada ou cache do PostgREST desatualizado)';
  if (e.code === '42501') return 'Singu negou EXECUTE da função à chave do DataHub';
  if (e.code === '57014') return 'Singu excedeu o tempo de consulta';
  // O supabase-js pode devolver o abort como erro (mensagem "AbortError: ...") em vez de lançar.
  if (
    e.name === 'AbortError' ||
    e.name === 'TimeoutError' ||
    /^(AbortError|TimeoutError)\b/.test(e.message ?? '')
  )
    return 'Singu não respondeu em 8 s';
  return `Singu: ${e.message ?? 'erro desconhecido'}`;
}

async function lerResumoSingu(): Promise<ResumoSingu> {
  if (resumoCache && resumoCache.expira > Date.now()) return resumoCache.dados;
  if (resumoEmVoo) return resumoEmVoo;
  // A falha não fica presa: o `finally` libera a próxima tentativa.
  resumoEmVoo = buscarResumoSingu().finally(() => {
    resumoEmVoo = null;
  });
  return resumoEmVoo;
}

async function buscarResumoSingu(): Promise<ResumoSingu> {
  const reg = CONNECTION_REGISTRY.bancodadosclientes;
  const url = Deno.env.get(reg.urlEnv);
  const key = Deno.env.get(reg.keyEnv);
  if (!url || !key) throw new Error(`Credencial ${reg.urlEnv} / ${reg.keyEnv} ausente na edge`);
  const client = createClient(url, key, {
    global: {
      fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8_000) }),
    },
  });
  let resp: { data: unknown; error: { code?: string; message?: string } | null };
  try {
    resp = await client.rpc('fator_x_resumo_institucional');
  } catch (e) {
    throw new Error(motivoResumo(e as Error));
  }
  if (resp.error) throw new Error(motivoResumo(resp.error));
  const d = resp.data as ResumoSingu | null;
  const inteiro = (v: unknown) => Number.isInteger(v) && (v as number) >= 0;
  if (
    !d ||
    d.versao !== 1 ||
    !inteiro(d.clientes_ativos) ||
    !inteiro(d.fornecedores_ativos) ||
    !inteiro(d.transportadoras_ativas) ||
    typeof d.regras !== 'object' ||
    d.regras === null
  )
    throw new Error('Resposta do Singu fora do contrato (versao 1)');
  resumoCache = { expira: Date.now() + RESUMO_SINGU_TTL_MS, dados: d };
  return d;
}

/** Para `list_entities`: a falha do Singu vira -1 com motivo, sem derrubar as outras entidades. */
async function lerResumoSemLancar(): Promise<{ dados: ResumoSingu | null; erro: string | null }> {
  try {
    return { dados: await lerResumoSingu(), erro: null };
  } catch (e) {
    return { dados: null, erro: e instanceof Error ? e.message : String(e) };
  }
}

/* ── Entity mappings ─────────────────────────────────── */

interface EntityMappingTable {
  connection: string;
  table: string;
  id_column: string;
  display_column?: string;
  filter?: string;
}

interface EntityMappingSecondary {
  table: string;
  join_col: string;
  join_source?: string;
  fields?: string[];
  extra_filter?: string;
  limit?: number;
}

interface EntityMappingCrossDb {
  connection: string;
  table: string;
  match_by: string;
}

interface EntityMapping {
  primary: EntityMappingTable;
  secondary?: EntityMappingSecondary[];
  cross_db?: EntityMappingCrossDb[];
  sensitive_fields?: string[];
  group_by?: string;
  exclude_self?: boolean;
}

const ENTITY_MAPPINGS: Record<string, EntityMapping> = {
  cliente: {
    primary: {
      connection: 'bancodadosclientes',
      table: 'companies',
      id_column: 'id',
      display_column: 'razao_social',
      filter:
        "is_customer = true AND status = 'ativo' AND razao_social IS NOT NULL AND razao_social != ''",
    },
    secondary: [
      { table: 'customers', join_col: 'company_id', fields: ['vendedor_id', 'vendedor_nome'] },
      {
        table: 'company_addresses',
        join_col: 'company_id',
        fields: ['cidade', 'estado', 'cep'],
        extra_filter: 'is_primary = true',
      },
      { table: 'company_phones', join_col: 'company_id', fields: ['phone'] },
      { table: 'company_emails', join_col: 'company_id', fields: ['email'] },
    ],
    cross_db: [{ connection: 'backupgiftstore', table: 'contacts', match_by: 'phone' }],
    group_by: 'grupo_economico_id',
    exclude_self: true,
  },
  fornecedor: {
    primary: {
      connection: 'bancodadosclientes',
      table: 'companies',
      id_column: 'id',
      display_column: 'razao_social',
      filter: "is_supplier = true AND status = 'ativo'",
    },
    secondary: [
      {
        table: 'suppliers',
        join_col: 'company_id',
        fields: ['homologado', 'score_geral', 'data_homologacao'],
      },
      {
        table: 'company_addresses',
        join_col: 'company_id',
        fields: ['cidade', 'estado'],
        extra_filter: 'is_primary = true',
      },
    ],
    cross_db: [{ connection: 'supabase-fuchsia-kite', table: 'suppliers', match_by: 'cnpj_raiz' }],
  },
  transportadora: {
    primary: {
      connection: 'bancodadosclientes',
      table: 'companies',
      id_column: 'id',
      display_column: 'razao_social',
      filter: "is_carrier = true AND status = 'ativo'",
    },
    secondary: [
      { table: 'carriers', join_col: 'company_id', fields: ['score_geral', 'cobertura_estados'] },
      {
        table: 'company_addresses',
        join_col: 'company_id',
        fields: ['cidade', 'estado'],
        extra_filter: 'is_primary = true',
      },
    ],
  },
  produto: {
    primary: {
      connection: 'supabase-fuchsia-kite',
      table: 'products',
      id_column: 'id',
      display_column: 'name',
    },
    secondary: [
      { table: 'product_variants', join_col: 'product_id', fields: ['sku', 'color_name'] },
      { table: 'product_images', join_col: 'product_id', fields: ['url', 'type'], limit: 5 },
    ],
  },
  colaborador: {
    primary: {
      connection: 'gestao_time_promo',
      table: 'colaboradores',
      id_column: 'id',
      display_column: 'nome_completo',
      filter: "status = 'ativo'",
    },
    secondary: [
      { table: 'departamentos', join_col: 'id', join_source: 'departamento_id', fields: ['nome'] },
      { table: 'cargos', join_col: 'id', join_source: 'cargo_id', fields: ['nome', 'nivel'] },
    ],
    sensitive_fields: ['cpf', 'salario', 'conta_bancaria', 'pix'],
    cross_db: [{ connection: 'bancodadosclientes', table: 'users', match_by: 'email' }],
  },
  conversa_whatsapp: {
    primary: {
      connection: 'backupgiftstore',
      table: 'contacts',
      id_column: 'id',
      display_column: 'name',
    },
    secondary: [
      {
        table: 'messages',
        join_col: 'contact_id',
        fields: ['body', 'type', 'timestamp'],
        limit: 50,
      },
    ],
    cross_db: [{ connection: 'bancodadosclientes', table: 'company_phones', match_by: 'phone' }],
  },
};

const CAMPOS_SENSIVEIS = new Set(
  Object.values(ENTITY_MAPPINGS).flatMap((m) => m.sensitive_fields ?? []),
);

/* ── Filter parser helper ────────────────────────────── */

/** Só os métodos que o parser chama — tipar o builder do PostgREST nominalmente só empurraria o `any` para dentro. */
interface FilterableQuery<Q> {
  eq(column: string, value: unknown): Q;
  neq(column: string, value: unknown): Q;
  not(column: string, operator: string, value: unknown): Q;
}

interface DynamicFilterableQuery<Q> extends FilterableQuery<Q> {
  ilike(column: string, value: unknown): Q;
  gt(column: string, value: unknown): Q;
  lt(column: string, value: unknown): Q;
  gte(column: string, value: unknown): Q;
  lte(column: string, value: unknown): Q;
}

function applyStaticFilter<Q extends FilterableQuery<Q>>(query: Q, filterStr: string): Q {
  const parts = filterStr.split(' AND ').map((f: string) => f.trim());
  for (const f of parts) {
    const eqMatch = f.match(/^(\w+)\s*=\s*(.+)$/);
    if (eqMatch) {
      const [, col, val] = eqMatch;
      const cleanVal = val.replace(/^'|'$/g, '');
      if (cleanVal === 'true') query = query.eq(col, true);
      else if (cleanVal === 'false') query = query.eq(col, false);
      else query = query.eq(col, cleanVal);
    }
    const neqMatch = f.match(/^(\w+)\s*(IS NOT NULL|!= '')$/i);
    if (neqMatch) {
      const [, col, op] = neqMatch;
      if (op.toUpperCase() === 'IS NOT NULL') query = query.not(col, 'is', null);
      else query = query.neq(col, '');
    }
  }
  return query;
}

/* ── Dynamic filters from client ─────────────────────── */

function applyDynamicFilters<Q extends DynamicFilterableQuery<Q>>(
  query: Q,
  filters: Array<Record<string, unknown>>,
): Q {
  for (const f of filters) {
    if (!f.column || !f.operator) continue;
    const col = String(f.column).replace(/[^a-zA-Z0-9_]/g, '');
    const val = f.value;
    switch (f.operator) {
      case 'eq':
        if (val === 'true') query = query.eq(col, true);
        else if (val === 'false') query = query.eq(col, false);
        else query = query.eq(col, val);
        break;
      case 'neq':
        query = query.neq(col, val);
        break;
      case 'ilike':
        query = query.ilike(col, val);
        break;
      case 'gt':
        query = query.gt(col, val);
        break;
      case 'lt':
        query = query.lt(col, val);
        break;
      case 'gte':
        query = query.gte(col, val);
        break;
      case 'lte':
        query = query.lte(col, val);
        break;
    }
  }
  return query;
}

/* ── Main handler ────────────────────────────────────── */

serve(
  handlerComTelemetria('datahub-query', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    try {
      const authHeader = req.headers.get('Authorization') ?? '';
      if (!authHeader)
        return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
          status: 401,
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });

      const supabaseUrl = requireEnv('SUPABASE_URL');
      const supabaseKey = requireEnv('SUPABASE_ANON_KEY');
      if (!supabaseUrl || !supabaseKey)
        return new Response(
          JSON.stringify({ error: 'Missing SUPABASE_URL or SUPABASE_ANON_KEY env vars' }),
          { status: 500, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );

      const supabase = createClient(supabaseUrl, supabaseKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user)
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      // Antes: 400 com `{ error: 'Payload inválido', details: fieldErrors }`.
      // Agora é o 422 canônico com `fields[]` campo a campo.
      const { data: parsed, error: validationError } = await parseBody(req, DatahubQueryContracts, {
        defaultVersion: 'v1',
      });
      if (validationError) return validationError;
      const body = parsed!;
      const { action } = body;

      // Leituras baratas (aba Fatos, monitor de saúde) têm cota própria de 20/min; o sufixo
      // `:leitura` separa as cotas, porque o store do limitador é indexado só pelo identificador.
      const leitura =
        action === 'list_entities' || action === 'read_config' || action === 'health_check';
      const rateCheck = await checkRateLimit(
        leitura
          ? `${getRateLimitIdentifier(req, user.id)}:leitura`
          : getRateLimitIdentifier(req, user.id),
        leitura ? RATE_LIMITS.datahub : RATE_LIMITS.heavy,
      );
      if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

      // Dado de cliente/fornecedor/transportadora e do Singu; dado de produto e do Promo Gifts.
      // O DataHub consulta, mas nao grava: a escrita pertence ao sistema dono.
      // Espelho de src/config/datahub-write-lock.ts, que aplica a mesma trava na tela.
      const WRITE_LOCKED_ENTITIES: Record<string, string> = {
        cliente: 'Singu',
        fornecedor: 'Singu',
        transportadora: 'Singu',
        produto: 'Promo Gifts',
        colaborador: 'Departamento Pessoal',
        conversa_whatsapp: 'Zapp',
      };
      const WRITE_ACTIONS = new Set([
        'update_field',
        'batch_update',
        'create_record',
        'delete_record',
      ]);
      const writeEntity = String(body.entity ?? '');
      if (WRITE_ACTIONS.has(action) && WRITE_LOCKED_ENTITIES[writeEntity]) {
        return new Response(
          JSON.stringify({
            error:
              `Escrita bloqueada: ${writeEntity} pertence ao ${WRITE_LOCKED_ENTITIES[writeEntity]}. ` +
              'O DataHub e somente leitura sobre esse dado; a alteracao deve ser feita no sistema dono.',
          }),
          { status: 403, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      // SQL livre na origem e estado da sincronização (gravado com service_role) valem para todos
      // os workspaces: só administrador da plataforma. Erro na conferência nega.
      // identity_resolution cruza pessoas em todas as origens (inclusive colaboradores).
      // list_rls_policies descreve a segurança dos outros sistemas.
      const ACOES_DE_ADMIN = new Set([
        'execute_sql',
        'list_rls_policies',
        'toggle_sync',
        'sync_to_cerebro',
        'identity_resolution',
      ]);
      if (ACOES_DE_ADMIN.has(action)) {
        const { data: ehAdmin, error: erroAdmin } = await supabase.rpc('is_platform_admin', {
          _user_id: user.id,
        });
        if (erroAdmin) console.error('datahub-query is_platform_admin:', erroAdmin);
        if (erroAdmin || ehAdmin !== true) {
          return new Response(
            JSON.stringify({ error: 'Ação restrita a administradores da plataforma.' }),
            {
              status: 403,
              headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
            },
          );
        }
      }

      // Leitura de registro (cliente, colaborador, conversa): a chave do DataHub não tem recorte por
      // pessoa na origem, então quem confere é aqui. Mesma permissão que a rota `/datahub` pede.
      const LEITURA_DE_REGISTRO = new Set([
        'query_entity',
        'summarize_conversation',
        'natural_language_query',
        'table_qa',
        'stats',
        'list_tables',
      ]);
      if (LEITURA_DE_REGISTRO.has(action)) {
        const auth = await authenticateRequest(req);
        if (auth.error) return auth.error;
        const [admin, permitido] = await Promise.all([
          supabase.rpc('is_workspace_admin', {
            _user_id: user.id,
            _workspace_id: auth.workspaceId,
          }),
          supabase.rpc('user_has_permission', {
            p_user_id: user.id,
            p_workspace_id: auth.workspaceId,
            p_permission_key: 'datahub.read',
          }),
        ]);
        for (const { error } of [admin, permitido]) {
          if (error) console.error('datahub-query permissão:', error.message);
        }
        if (admin.data !== true && permitido.data !== true) {
          return new Response(
            JSON.stringify({ error: 'Você não tem permissão para consultar o DataHub.' }),
            {
              status: 403,
              headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
            },
          );
        }
      }

      // ═══ ACTION: test_connections (Optimized with Streaming) ═══
      if (action === 'test_connections') {
        const isStreaming = body.streaming === true;

        if (isStreaming) {
          const stream = new ReadableStream({
            async start(controller) {
              controller.enqueue(sseEvent('start', { timestamp: new Date().toISOString() }));

              for (const [connId] of Object.entries(CONNECTION_REGISTRY)) {
                try {
                  const client = getExternalClient(connId);
                  const testTable =
                    connId === 'bancodadosclientes'
                      ? 'companies'
                      : connId === 'supabase-fuchsia-kite'
                        ? 'products'
                        : connId === 'gestao_time_promo'
                          ? 'colaboradores'
                          : 'contacts';

                  const startTime = performance.now();
                  const { count, error } = await client
                    .from(testTable)
                    .select('id', { count: 'exact', head: true });
                  const latency = Math.round(performance.now() - startTime);

                  if (error) throw new Error(error.message);

                  controller.enqueue(
                    sseEvent('connection', {
                      id: connId,
                      status: 'connected',
                      count: count ?? 0,
                      latency_ms: latency,
                    }),
                  );
                } catch (e: unknown) {
                  controller.enqueue(
                    sseEvent('connection', {
                      id: connId,
                      status: 'error',
                      error: e instanceof Error ? e.message : 'Unknown',
                    }),
                  );
                }
              }

              controller.enqueue(sseEvent('done', { timestamp: new Date().toISOString() }));
              controller.close();
            },
          });

          return new Response(stream, {
            headers: {
              ...getCorsHeaders(req),
              'Content-Type': 'text/event-stream',
              'Cache-Control': 'no-cache',
              Connection: 'keep-alive',
            },
          });
        }

        // Fallback to legacy JSON for compatibility
        const results: Record<string, { status: string; count?: number; error?: string }> = {};
        for (const [connId] of Object.entries(CONNECTION_REGISTRY)) {
          try {
            const client = getExternalClient(connId);
            const testTable =
              connId === 'bancodadosclientes'
                ? 'companies'
                : connId === 'supabase-fuchsia-kite'
                  ? 'products'
                  : connId === 'gestao_time_promo'
                    ? 'colaboradores'
                    : 'contacts';
            const { count, error } = await client
              .from(testTable)
              .select('id', { count: 'exact', head: true });
            if (error) throw new Error(error.message);
            results[connId] = { status: 'connected', count: count ?? 0 };
          } catch (e: unknown) {
            results[connId] = {
              status: 'error',
              error: e instanceof Error ? e.message : 'Unknown',
            };
          }
        }
        return new Response(JSON.stringify({ connections: results }), {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }

      // ═══ ACTION: list_entities (Optimized with Streaming) ═══
      if (action === 'list_entities') {
        const isStreaming = body.streaming === true;

        if (isStreaming) {
          const stream = new ReadableStream({
            async start(controller) {
              controller.enqueue(
                sseEvent('start', { total_entities: Object.keys(ENTITY_MAPPINGS).length }),
              );
              const resumo = await lerResumoSemLancar();

              for (const [entityId, mapping] of Object.entries(ENTITY_MAPPINGS)) {
                const campoResumo = ENTIDADES_DO_RESUMO[entityId];
                if (campoResumo) {
                  controller.enqueue(
                    sseEvent(
                      'entity_count',
                      resumo.dados
                        ? { id: entityId, count: resumo.dados[campoResumo] }
                        : { id: entityId, count: -1, motivo: resumo.erro },
                    ),
                  );
                  continue;
                }
                try {
                  const client = getExternalClient(mapping.primary.connection);
                  let query = client
                    .from(mapping.primary.table)
                    .select('id', { count: 'exact', head: true });
                  if (mapping.primary.filter)
                    query = applyStaticFilter(query, mapping.primary.filter);

                  const startTime = performance.now();
                  const { count, error } = await query;
                  const latency = Math.round(performance.now() - startTime);

                  if (error) throw new Error(error.message);

                  controller.enqueue(
                    sseEvent('entity_count', {
                      id: entityId,
                      count: count ?? 0,
                      latency_ms: latency,
                    }),
                  );
                } catch {
                  controller.enqueue(sseEvent('entity_count', { id: entityId, count: -1 }));
                }
              }

              controller.enqueue(sseEvent('done', { timestamp: new Date().toISOString() }));
              controller.close();
            },
          });

          return new Response(stream, {
            headers: {
              ...getCorsHeaders(req),
              'Content-Type': 'text/event-stream',
              'Cache-Control': 'no-cache',
            },
          });
        }

        const counts: Record<string, number> = {};
        const erros: Record<string, string> = {};
        const resumo = await lerResumoSemLancar();
        for (const [entityId, mapping] of Object.entries(ENTITY_MAPPINGS)) {
          const campoResumo = ENTIDADES_DO_RESUMO[entityId];
          if (campoResumo) {
            if (resumo.dados) counts[entityId] = resumo.dados[campoResumo];
            else {
              counts[entityId] = -1;
              erros[entityId] = resumo.erro ?? 'Singu indisponível';
            }
            continue;
          }
          try {
            const client = getExternalClient(mapping.primary.connection);
            let query = client
              .from(mapping.primary.table)
              .select('id', { count: 'exact', head: true });
            if (mapping.primary.filter) query = applyStaticFilter(query, mapping.primary.filter);
            const { count, error } = await query;
            if (error) throw new Error(error.message);
            if (count === null) throw new Error('Banco não devolveu a contagem');
            counts[entityId] = count;
          } catch (e: unknown) {
            counts[entityId] = -1;
            erros[entityId] = e instanceof Error ? e.message : String(e);
          }
        }
        // `zero_confiavel`: esta edge devolve -1 (com motivo em `erros`) quando a leitura falha,
        // então 0 aqui é medição, não erro engolido.
        return new Response(JSON.stringify({ entities: counts, erros, zero_confiavel: true }), {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }

      // ═══ ACTION: query_entity ═══
      if (action === 'query_entity') {
        const {
          entity,
          search: searchTerm,
          page = 0,
          // `queryEntity` do front manda o tamanho como `limit`; ignorado, vinham sempre 25.
          page_size = limitePedido(body) ?? 25,
          record_id,
          sort_column,
          sort_direction = 'asc',
          filters: dynamicFilters = [],
          exclude_id,
        } = body;

        const mapping = entity ? ENTITY_MAPPINGS[entity] : undefined;
        if (!mapping)
          return new Response(JSON.stringify({ error: `Unknown entity: ${entity}` }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });

        const client = getExternalClient(mapping.primary.connection);
        const prim = mapping.primary;

        // ─── Single record with enrichment ───
        if (record_id) {
          const { data: record, error } = await client
            .from(prim.table)
            .select('*')
            .eq(prim.id_column, record_id)
            .single();
          if (error) throw new Error(error.message);

          if (mapping.sensitive_fields) {
            for (const sf of mapping.sensitive_fields) {
              if (record && sf in record) record[sf] = '***REDACTED***';
            }
          }

          // enriched guarda as linhas de cada tabela secundaria, indexadas pelo nome da tabela.
          const enriched: Record<string, Array<Record<string, unknown>>> = {};
          if (mapping.secondary) {
            for (const sec of mapping.secondary) {
              try {
                const joinCol = sec.join_col;
                const joinVal = sec.join_source ? record[sec.join_source] : record_id;
                let sq = client
                  .from(sec.table)
                  .select(sec.fields ? sec.fields.join(',') : '*')
                  .eq(joinCol, joinVal);
                if (sec.extra_filter) sq = applyStaticFilter(sq, sec.extra_filter);
                if (sec.limit) sq = sq.limit(sec.limit);
                const { data: secData } = await sq;
                enriched[sec.table] = Array.isArray(secData)
                  ? (secData as unknown as Array<Record<string, unknown>>)
                  : [];
              } catch {
                enriched[sec.table] = [];
              }
            }
          }

          const crossData: Record<string, Array<Record<string, unknown>>> = {};
          if (mapping.cross_db) {
            for (const cross of mapping.cross_db) {
              try {
                const crossClient = getExternalClient(cross.connection);
                let matchValue: string | null = null;
                if (cross.match_by === 'phone' && enriched['company_phones']?.length > 0) {
                  matchValue = String(enriched['company_phones'][0].phone ?? '');
                } else if (cross.match_by === 'email') {
                  matchValue = record?.email ?? null;
                } else if (cross.match_by === 'cnpj_raiz' && record?.cnpj) {
                  matchValue = record.cnpj.substring(0, 8);
                } else if (cross.match_by === 'phone' && record?.phone) {
                  matchValue = record.phone;
                }
                if (matchValue) {
                  const { data: crossResult } = await crossClient
                    .from(cross.table)
                    .select('*')
                    .eq(cross.match_by, matchValue)
                    .limit(5);
                  crossData[`${cross.connection}.${cross.table}`] = crossResult ?? [];
                }
              } catch {
                crossData[`${cross.connection}.${cross.table}`] = [];
              }
            }
          }

          // ─── Sentiment Analysis for WhatsApp conversations (HuggingFace, fire-and-forget enrichment) ───
          let sentiment: Record<string, unknown> | null = null;
          const hfToken = Deno.env.get('HF_API_TOKEN');
          if (entity === 'conversa_whatsapp' && hfToken && enriched['messages']?.length > 0) {
            try {
              const recentMessages = enriched['messages']
                .slice(0, 10)
                .map((m: Record<string, unknown>) => String(m.body || '').substring(0, 200))
                .filter((t: string) => t.length > 3)
                .join('. ');
              if (recentMessages.length > 10) {
                const sentResp = await fetchWithTimeout(
                  'https://router.huggingface.co/hf-inference/models/cardiffnlp/twitter-roberta-base-sentiment-latest',
                  {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${hfToken}`,
                    },
                    body: JSON.stringify({ inputs: recentMessages.substring(0, 512) }),
                  },
                );
                if (sentResp.ok) {
                  const sentResult = await sentResp.json();
                  const labels = Array.isArray(sentResult?.[0]) ? sentResult[0] : sentResult;
                  if (Array.isArray(labels)) {
                    const sorted = [...labels].sort(
                      (a: Record<string, unknown>, b: Record<string, unknown>) =>
                        (b.score as number) - (a.score as number),
                    );
                    const labelMap: Record<string, string> = {
                      positive: 'positivo',
                      negative: 'negativo',
                      neutral: 'neutro',
                    };
                    sentiment = {
                      dominant: labelMap[sorted[0]?.label as string] || sorted[0]?.label,
                      score: Math.round((sorted[0]?.score as number) * 100) / 100,
                      breakdown: sorted.map((s: Record<string, unknown>) => ({
                        label: labelMap[s.label as string] || s.label,
                        score: Math.round((s.score as number) * 100) / 100,
                      })),
                      messages_analyzed: Math.min(10, enriched['messages'].length),
                      model: 'cardiffnlp/twitter-roberta-base-sentiment-latest',
                    };
                  }
                }
              }
            } catch {
              /* sentiment is optional, ignore errors */
            }
          }

          return new Response(
            JSON.stringify({
              record,
              enriched,
              cross_db: crossData,
              ...(sentiment ? { sentiment } : {}),
            }),
            { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
          );
        }

        // ─── List query ───
        let query = client.from(prim.table).select('*', { count: 'exact' });

        // Static entity filters
        if (prim.filter) query = applyStaticFilter(query, prim.filter);

        // Dynamic filters from client
        if (dynamicFilters.length > 0) query = applyDynamicFilters(query, dynamicFilters);

        // Search
        if (searchTerm && prim.display_column) {
          query = query.ilike(prim.display_column, `%${searchTerm}%`);
        }

        // Exclude self (for group queries)
        if (exclude_id) {
          query = query.neq(prim.id_column, exclude_id);
        }

        // Sorting
        const sortCol = sort_column || prim.display_column;
        const sortDir = sort_direction === 'desc' ? false : true;
        if (sortCol) query = query.order(sortCol, { ascending: sortDir });

        // Pagination
        const from = page * page_size;
        query = query.range(from, from + page_size - 1);

        const { data, count, error } = await query;
        if (error) throw new Error(error.message);

        // Strip sensitive
        if (mapping.sensitive_fields && data) {
          for (const row of data) {
            for (const sf of mapping.sensitive_fields) {
              if (sf in row) row[sf] = '***';
            }
          }
        }

        return new Response(
          JSON.stringify({
            data: data ?? [],
            total: count ?? 0,
            page,
            page_size,
            total_pages: Math.ceil((count ?? 0) / page_size),
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      // ═══ ACTION: update_field ═══
      if (action === 'update_field') {
        const { entity, record_id: updateId, field, value } = body;
        if (!field)
          return new Response(JSON.stringify({ error: 'Missing required: field' }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        const mapping = entity ? ENTITY_MAPPINGS[entity] : undefined;
        if (!mapping)
          return new Response(JSON.stringify({ error: `Unknown entity: ${entity}` }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });

        // Block sensitive fields
        if (mapping.sensitive_fields?.includes(field)) {
          return new Response(
            JSON.stringify({ error: 'Cannot edit sensitive/LGPD-protected fields' }),
            {
              status: 403,
              headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
            },
          );
        }

        // Block id and system columns
        const blockedCols = new Set(['id', 'created_at', 'search_vector']);
        if (blockedCols.has(field)) {
          return new Response(JSON.stringify({ error: `Column "${field}" cannot be edited` }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        }

        const client = getExternalClient(mapping.primary.connection);
        const prim = mapping.primary;

        // Parse value types
        let parsedValue: string | number | boolean | null = null;
        if (value === null || value === undefined || value === '') parsedValue = null;
        else if (typeof value === 'boolean' || typeof value === 'number') parsedValue = value;
        else if (typeof value === 'string') {
          if (value === 'true') parsedValue = true;
          else if (value === 'false') parsedValue = false;
          else if (/^\d+$/.test(value)) parsedValue = parseInt(value, 10);
          else if (/^\d+\.\d+$/.test(value)) parsedValue = parseFloat(value);
          else parsedValue = value;
        } else {
          return new Response(
            JSON.stringify({ error: 'Invalid value: expected string, number, boolean or null' }),
            {
              status: 400,
              headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
            },
          );
        }

        const { data: updated, error: updateError } = await client
          .from(prim.table)
          .update({ [field]: parsedValue, updated_at: new Date().toISOString() })
          .eq(prim.id_column, updateId)
          .select('*')
          .single();

        if (updateError) {
          // Retry without updated_at if column doesn't exist
          const { data: updated2, error: updateError2 } = await client
            .from(prim.table)
            .update({ [field]: parsedValue })
            .eq(prim.id_column, updateId)
            .select('*')
            .single();
          if (updateError2) throw new Error(updateError2.message);
          return new Response(JSON.stringify({ success: true, record: updated2 }), {
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        }

        return new Response(JSON.stringify({ success: true, record: updated }), {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }

      // ═══ ACTION: batch_update ═══
      if (action === 'batch_update') {
        const { entity, record_ids, field, value } = body;
        if (!entity || !Array.isArray(record_ids) || !record_ids.length || !field) {
          return new Response(
            JSON.stringify({ error: 'Missing required: entity, record_ids[], field, value' }),
            {
              status: 400,
              headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
            },
          );
        }
        if (record_ids.length > 100) {
          return new Response(JSON.stringify({ error: 'Max 100 records per batch' }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        }

        const mapping = ENTITY_MAPPINGS[entity];
        if (!mapping)
          return new Response(JSON.stringify({ error: `Unknown entity: ${entity}` }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });

        if (mapping.sensitive_fields?.includes(field)) {
          return new Response(
            JSON.stringify({ error: 'Cannot edit sensitive/LGPD-protected fields' }),
            {
              status: 403,
              headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
            },
          );
        }

        const blockedCols = new Set(['id', 'created_at', 'search_vector']);
        if (blockedCols.has(field)) {
          return new Response(JSON.stringify({ error: `Column "${field}" cannot be edited` }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        }

        const client = getExternalClient(mapping.primary.connection);
        const prim = mapping.primary;

        let parsedValue: string | number | boolean | null = null;
        if (value === null || value === undefined || value === '') parsedValue = null;
        else if (typeof value === 'boolean' || typeof value === 'number') parsedValue = value;
        else if (typeof value === 'string') {
          if (value === 'true') parsedValue = true;
          else if (value === 'false') parsedValue = false;
          else if (/^\d+$/.test(value)) parsedValue = parseInt(value, 10);
          else if (/^\d+\.\d+$/.test(value)) parsedValue = parseFloat(value);
          else parsedValue = value;
        } else {
          return new Response(
            JSON.stringify({ error: 'Invalid value: expected string, number, boolean or null' }),
            {
              status: 400,
              headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
            },
          );
        }

        const updatePayload: Record<string, unknown> = { [field]: parsedValue };

        // Try with updated_at first
        const { data: updated, error: updateError } = await client
          .from(prim.table)
          .update({ ...updatePayload, updated_at: new Date().toISOString() })
          .in(prim.id_column, record_ids)
          .select('*');

        if (updateError) {
          // Retry without updated_at
          const { data: updated2, error: updateError2 } = await client
            .from(prim.table)
            .update(updatePayload)
            .in(prim.id_column, record_ids)
            .select('*');
          if (updateError2) throw new Error(updateError2.message);
          return new Response(
            JSON.stringify({
              success: true,
              updated_count: updated2?.length ?? 0,
              records: updated2,
            }),
            { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
          );
        }

        return new Response(
          JSON.stringify({ success: true, updated_count: updated?.length ?? 0, records: updated }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      // ═══ ACTION: create_record ═══
      if (action === 'create_record') {
        const { entity, data: recordData } = body;
        if (!entity || !recordData || typeof recordData !== 'object') {
          return new Response(JSON.stringify({ error: 'Missing required: entity, data' }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        }

        const mapping = ENTITY_MAPPINGS[entity];
        if (!mapping)
          return new Response(JSON.stringify({ error: `Unknown entity: ${entity}` }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });

        const recordFields = recordData as Record<string, unknown>;

        // Block sensitive fields from being set
        if (mapping.sensitive_fields) {
          for (const sf of mapping.sensitive_fields) {
            delete recordFields[sf];
          }
        }

        // Remove blocked system columns
        const blockedCols = ['id', 'created_at', 'updated_at', 'search_vector'];
        for (const col of blockedCols) {
          delete recordFields[col];
        }

        const client = getExternalClient(mapping.primary.connection);
        const prim = mapping.primary;

        const { data: created, error: createError } = await client
          .from(prim.table)
          .insert(recordFields)
          .select('*')
          .single();

        if (createError) throw new Error(createError.message);

        return new Response(JSON.stringify({ success: true, record: created }), {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }

      // ═══ ACTION: delete_record ═══
      if (action === 'delete_record') {
        // Nenhuma entidade: o DataHub não é dono de nenhum dado, então não apaga
        // registro físico em banco de ninguém.
        return new Response(
          JSON.stringify({
            error: 'O DataHub não exclui registros: a exclusão é feita no sistema dono do dado.',
          }),
          { status: 403, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      // ═══ ACTION: summarize_conversation — Summarize WhatsApp conversation ═══
      if (action === 'summarize_conversation') {
        const { entity, record_id: sumId } = body;
        if (!entity || !sumId)
          return new Response(JSON.stringify({ error: 'entity and record_id required' }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });

        const mapping = ENTITY_MAPPINGS[entity];
        if (!mapping)
          return new Response(JSON.stringify({ error: `Unknown entity: ${entity}` }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });

        const client = getExternalClient(mapping.primary.connection);

        // Get messages for the conversation
        let messages: Array<Record<string, unknown>> = [];
        if (mapping.secondary) {
          for (const sec of mapping.secondary) {
            if (sec.table === 'messages' || sec.table.includes('message')) {
              const { data } = await client
                .from(sec.table)
                .select('body, from_me, timestamp')
                .eq(sec.join_col, sumId)
                .order('timestamp', { ascending: true })
                .limit(50);
              messages = data || [];
              break;
            }
          }
        }

        if (messages.length === 0) {
          return new Response(
            JSON.stringify({ summary: 'Nenhuma mensagem encontrada.', message_count: 0 }),
            { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
          );
        }

        // Build conversation text
        const convoText = messages
          .map(
            (m: Record<string, unknown>) =>
              `${m.from_me ? 'Agente' : 'Cliente'}: ${String(m.body || '').substring(0, 300)}`,
          )
          .join('\n');

        // Summarize using HF LLM via Gateway
        const gatewayUrl = `${supabaseUrl}/functions/v1/llm-gateway`;
        const sumResp = await fetchWithTimeout(gatewayUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
            apikey: supabaseKey,
          },
          body: JSON.stringify({
            model: 'huggingface/mistralai/Mistral-Small-24B-Instruct-2501',
            messages: [
              {
                role: 'system',
                content:
                  'Resuma esta conversa em 3-5 frases em português. Destaque: assunto principal, decisões tomadas, próximos passos, e tom geral (positivo/negativo/neutro).',
              },
              { role: 'user', content: convoText.substring(0, 4000) },
            ],
            temperature: 0.3,
            max_tokens: 500,
          }),
        });
        const sumResult = await sumResp.json();

        return new Response(
          JSON.stringify({
            summary: sumResult.content || 'Não foi possível gerar resumo.',
            message_count: messages.length,
            model: 'mistralai/Mistral-Small-24B-Instruct-2501',
            tokens: sumResult.tokens,
            cost_usd: sumResult.cost_usd || 0,
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      // ═══ ACTION: natural_language_query — Text-to-SQL (#28) ═══
      if (action === 'natural_language_query') {
        const { question, connection_id, max_rows } = body;
        if (!question)
          return new Response(JSON.stringify({ error: 'question required' }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });

        const connId = connection_id || 'bancodadosclientes';
        const _client = getExternalClient(connId);

        // Get table list for schema context
        const schemaHints: string[] = [];
        for (const [_entityName, mapping] of Object.entries(ENTITY_MAPPINGS)) {
          if (mapping.primary.connection === connId) {
            const cols = mapping.primary.display_column
              ? [mapping.primary.id_column, mapping.primary.display_column]
              : [mapping.primary.id_column];
            schemaHints.push(`${mapping.primary.table} (${cols.join(', ')})`);
          }
        }

        const schemaContext =
          schemaHints.length > 0
            ? `Tabelas disponíveis: ${schemaHints.join('; ')}`
            : `Conexão: ${connId} (PostgreSQL)`;

        // Generate SQL via LLM
        const sqlResp = await fetchWithTimeout(`${supabaseUrl}/functions/v1/llm-gateway`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
            apikey: supabaseKey,
          },
          body: JSON.stringify({
            model: 'huggingface/Qwen/Qwen3-30B-A3B',
            messages: [
              {
                role: 'system',
                content: `Você é um especialista em PostgreSQL. Gere APENAS o SQL (sem explicação, sem markdown, sem backticks) para responder a pergunta do usuário.\n\n${schemaContext}\n\nRegras:\n- SELECT apenas, nunca INSERT/UPDATE/DELETE\n- LIMIT ${max_rows || 25} sempre\n- Use ILIKE para buscas de texto\n- Retorne apenas o SQL puro`,
              },
              { role: 'user', content: question },
            ],
            temperature: 0.1,
            max_tokens: 500,
          }),
        });
        const sqlResult = await sqlResp.json();
        const generatedSql = (sqlResult.content || '').replace(/```sql\n?|```/g, '').trim();

        // ═══ SQL SANITIZATION (C2 fix) ═══
        const sqlUpper = generatedSql.toUpperCase();
        // Must start with SELECT
        if (!sqlUpper.startsWith('SELECT')) {
          return new Response(
            JSON.stringify({
              error: 'Generated query is not a SELECT statement',
              sql: generatedSql,
            }),
            {
              status: 400,
              headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
            },
          );
        }
        // Block dangerous statements (even if preceded by SELECT)
        const SQL_BLOCKLIST =
          /\b(DROP|DELETE|UPDATE|INSERT|ALTER|CREATE|GRANT|REVOKE|TRUNCATE|EXEC|EXECUTE|COPY|LOAD|INTO\s+OUTFILE|pg_shadow|pg_authid|pg_roles|information_schema\.role|pg_catalog\.pg_shadow|pg_user|current_setting|set_config)\b/i;
        if (SQL_BLOCKLIST.test(generatedSql)) {
          return new Response(
            JSON.stringify({ error: 'Generated SQL contains blocked keywords', sql: generatedSql }),
            {
              status: 403,
              headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
            },
          );
        }
        // Block multiple statements (semicolon followed by non-whitespace)
        if (/;[\s]*\S/.test(generatedSql)) {
          return new Response(
            JSON.stringify({ error: 'Multiple SQL statements not allowed', sql: generatedSql }),
            {
              status: 403,
              headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
            },
          );
        }

        // Return SQL for manual execution (NEVER execute directly)
        return new Response(
          JSON.stringify({
            sql: generatedSql,
            question,
            connection: connId,
            schema_context: schemaContext,
            status: 'sql_generated',
            note: 'SQL gerado para revisão. Execute via Supabase dashboard com read-only role.',
            model: 'Qwen/Qwen3-30B-A3B',
            cost_usd: sqlResult.cost_usd || 0,
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      // ═══ ACTION: table_qa — Perguntas sobre tabelas (#37) ═══
      if (action === 'table_qa') {
        const { question: tqQuestion, entity: tqEntity, record_id: _tqRecordId } = body;
        if (!tqQuestion || !tqEntity)
          return new Response(JSON.stringify({ error: 'question and entity required' }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });

        const mapping = ENTITY_MAPPINGS[tqEntity];
        if (!mapping)
          return new Response(JSON.stringify({ error: `Unknown entity: ${tqEntity}` }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });

        const client2 = getExternalClient(mapping.primary.connection);

        // Fetch sample data for context
        let query2 = client2.from(mapping.primary.table).select('*').limit(20);
        if (mapping.primary.filter) query2 = applyStaticFilter(query2, mapping.primary.filter);
        const { data: sampleData } = await query2;

        if (!sampleData || sampleData.length === 0) {
          return new Response(
            JSON.stringify({ answer: 'Nenhum dado encontrado para esta entidade.' }),
            { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
          );
        }

        // Build table context as CSV-like for the LLM
        const columns = Object.keys(sampleData[0]);
        const tableContext = [
          columns.join(' | '),
          ...sampleData.map((row: Record<string, unknown>) =>
            columns.map((c) => String(row[c] ?? '')).join(' | '),
          ),
        ].join('\n');

        // Ask LLM to answer based on table
        const tqResp = await fetchWithTimeout(`${supabaseUrl}/functions/v1/llm-gateway`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
            apikey: supabaseKey,
          },
          body: JSON.stringify({
            model: 'huggingface/Qwen/Qwen3-30B-A3B',
            messages: [
              {
                role: 'system',
                content:
                  'Você responde perguntas baseado APENAS nos dados da tabela fornecida. Responda em português, de forma concisa e precisa. Se a resposta não está nos dados, diga isso.',
              },
              {
                role: 'user',
                content: `Tabela (${mapping.primary.table}, ${sampleData.length} registros):\n${tableContext}\n\nPergunta: ${tqQuestion}`,
              },
            ],
            temperature: 0.1,
            max_tokens: 500,
          }),
        });
        const tqResult = await tqResp.json();

        return new Response(
          JSON.stringify({
            answer: tqResult.content || 'Não foi possível responder.',
            question: tqQuestion,
            entity: tqEntity,
            rows_analyzed: sampleData.length,
            model: 'Qwen/Qwen3-30B-A3B',
            cost_usd: tqResult.cost_usd || 0,
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      // ═══ ACTION: execute_sql — construtor de SQL da aba "Query" ═══
      // A aba chamava esta acao desde sempre e levava 400.
      //
      // DUAS GUARDAS, porque SQL livre contra banco de outro sistema e o caminho mais
      // curto para estrago:
      //   1. So aceita UMA instrucao e ela tem de comecar com SELECT ou WITH. Nada de
      //      `;` no meio, nada de DML/DDL. O DataHub, por decisao do dono, so ESPELHA.
      //   2. Roda pela convencao `exec_sql` (SECURITY DEFINER) que ja existe na origem.
      //      Se o projeto nao tem o helper, responde 501 com o motivo, em vez de erro cego.
      //
      // `project_ref` (o projeto escolhido na tela) e traduzido para a conexao pelo
      // SUPABASE_URL de cada uma — comparar refs evita aceitar id inventado.
      if (action === 'execute_sql') {
        const sqlBruto = String((body as Record<string, unknown>).sql ?? '')
          .trim()
          .replace(/;\s*$/, '');
        const refPedido = String((body as Record<string, unknown>).project_ref ?? '').trim();
        if (!sqlBruto) {
          return new Response(JSON.stringify({ error: 'sql é obrigatório' }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        }
        // Guarda 1 — somente leitura, uma instrucao (regra em `./guardas.ts`, testada).
        const veredito = vereditoDoSql(sqlBruto);
        if (!veredito.ok) {
          return new Response(JSON.stringify({ error: veredito.motivo }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        }

        // Traduz project_ref -> conexao, comparando com o ref real de cada projeto.
        let conexao: string | null = null;
        for (const connId of Object.keys(CONNECTION_REGISTRY)) {
          const reg = CONNECTION_REGISTRY[connId];
          const url = Deno.env.get(reg.urlEnv) ?? '';
          const ref = url.replace(/^https?:\/\//, '').split('.')[0];
          if (ref && ref === refPedido) {
            conexao = connId;
            break;
          }
        }
        if (!conexao) {
          return new Response(
            JSON.stringify({
              error: `Projeto não configurado nesta edge: ${refPedido || '(vazio)'}`,
            }),
            {
              status: 400,
              headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
            },
          );
        }

        const inicio = Date.now();
        try {
          const client = getExternalClient(conexao);
          const { data, error } = await client.rpc('exec_sql', { sql: sqlBruto });
          if (error) {
            const semHelper = /could not find the function|does not exist/i.test(error.message);
            return new Response(
              JSON.stringify({
                error: semHelper
                  ? 'O sistema dono deste banco não oferece consulta livre ao Fator X. Use as entidades do DataHub.'
                  : error.message,
                connection: conexao,
              }),
              {
                status: semHelper ? 501 : 400,
                headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
              },
            );
          }
          const rows = (Array.isArray(data) ? data : []) as Record<string, unknown>[];
          return new Response(
            JSON.stringify({
              rows,
              columns: rows.length > 0 ? Object.keys(rows[0]) : [],
              row_count: rows.length,
              duration_ms: Date.now() - inicio,
              connection: conexao,
              somente_leitura: true,
            }),
            { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
          );
        } catch (e) {
          console.error('datahub-query execute_sql:', e);
          return new Response(JSON.stringify({ error: 'Falha ao executar a consulta' }), {
            status: 503,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        }
      }
      // ═══ ACTION: list_rls_policies ═══
      // Reads pg_policies from each connected database via the
      // exec_sql RPC (assumes a SECURITY DEFINER function exists on each
      // remote project). Returns the live RLS contract so the
      // PermissionsTab can diff declared vs real policies.
      if (action === 'list_rls_policies') {
        const { connection: filterConn } = body as { connection?: string };
        const conns = filterConn
          ? [filterConn].filter((c) => c in CONNECTION_REGISTRY)
          : Object.keys(CONNECTION_REGISTRY);

        const result: Record<
          string,
          {
            ok: boolean;
            policies?: Array<{
              table: string;
              name: string;
              cmd: string;
              roles: string[];
              using?: string;
              with_check?: string;
            }>;
            error?: string;
            count?: number;
          }
        > = {};

        const sql = `
        SELECT tablename AS table,
               policyname AS name,
               cmd,
               roles,
               qual AS using_expr,
               with_check
        FROM pg_policies
        WHERE schemaname = 'public'
        ORDER BY tablename, policyname
      `;

        for (const connId of conns) {
          try {
            const client = getExternalClient(connId);
            // Try the exec_sql RPC convention. Falls back to a graceful error
            // when the helper RPC is not deployed in that project.
            const { data, error } = await rodarExecSql(client, sql);
            if (error) {
              result[connId] = { ok: false, error: motivoDoExecSql(error) };
              continue;
            }
            const policies = Array.isArray(data)
              ? data.map((row: Record<string, unknown>) => ({
                  table: String(row.table ?? row.tablename ?? ''),
                  name: String(row.name ?? row.policyname ?? ''),
                  cmd: String(row.cmd ?? '*'),
                  roles: Array.isArray(row.roles) ? (row.roles as string[]) : [],
                  using: row.using_expr ? String(row.using_expr) : undefined,
                  with_check: row.with_check ? String(row.with_check) : undefined,
                }))
              : [];
            result[connId] = { ok: true, policies, count: policies.length };
          } catch (e: unknown) {
            result[connId] = { ok: false, error: e instanceof Error ? e.message : String(e) };
          }
        }

        return new Response(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            connections: result,
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      // ═══ ACTION: health_check — Ping a specific project ═══
      if (action === 'health_check') {
        const { project_ref } = body as { project_ref?: string };
        // Find connection by matching known project refs
        const PROJECT_REF_MAP: Record<string, string> = {
          pgxfvjmuubtbowutlide: 'bancodadosclientes',
          doufsxqlfjyuvxuezpln: 'supabase-fuchsia-kite',
          rhqfnvvjdwvnulxybmrk: 'backupgiftstore',
          hncgwjbzdajfdztqgefe: 'gestao_time_promo',
        };
        const connId = project_ref ? PROJECT_REF_MAP[project_ref] : null;

        if (!connId || !CONNECTION_REGISTRY[connId]) {
          return new Response(
            JSON.stringify({ reachable: false, error: `Unknown project ref: ${project_ref}` }),
            {
              status: 200,
              headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
            },
          );
        }

        try {
          const client = getExternalClient(connId);
          const testTable =
            connId === 'bancodadosclientes'
              ? 'companies'
              : connId === 'supabase-fuchsia-kite'
                ? 'products'
                : connId === 'gestao_time_promo'
                  ? 'colaboradores'
                  : 'contacts';
          const { count, error: testError } = await client
            .from(testTable)
            .select('id', { count: 'exact', head: true });
          if (testError) throw new Error(testError.message);
          return new Response(
            JSON.stringify({ reachable: true, table_count: 1, total_rows: count ?? 0 }),
            { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
          );
        } catch (e: unknown) {
          return new Response(
            JSON.stringify({
              reachable: false,
              error: e instanceof Error ? e.message : 'Unknown error',
            }),
            {
              status: 200,
              headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
            },
          );
        }
      }

      // ═══ ACTION: identity_resolution — a mesma pessoa/empresa em todos os bancos ═══
      // A tela "Identity" do DataHub chamava esta acao desde sempre e levava 400.
      // Busca so por campo indexavel de cada origem: CNPJ/CPF/e-mail/telefone vao ao campo
      // correspondente; nome livre cai no display_column. Uma origem fora do ar nao derruba
      // as outras — entra em `fontes_com_erro`.
      if (action === 'identity_resolution') {
        const consulta = String((body as Record<string, unknown>).query ?? '').trim();
        const tipoInformado = String((body as Record<string, unknown>).query_type ?? 'auto');
        if (!consulta) {
          return new Response(JSON.stringify({ error: 'query é obrigatório' }), {
            status: 400,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        }
        const soDigitos = consulta.replace(/[^0-9]/g, '');
        const tipo = tipoDeChave(consulta, tipoInformado);

        // Origens e colunas onde cada tipo de chave pode aparecer.
        const ORIGENS_IDENTIDADE = [
          {
            connection: 'bancodadosclientes',
            tabelas: [
              { table: 'companies', colunas: { name: 'razao_social', cnpj: 'cnpj' } },
              { table: 'company_emails', colunas: { email: 'email' } },
              { table: 'company_phones', colunas: { phone: 'phone' } },
            ],
          },
          {
            connection: 'supabase-fuchsia-kite',
            tabelas: [
              { table: 'companies', colunas: { name: 'nome', cnpj: 'cnpj' } },
              { table: 'suppliers', colunas: { name: 'nome', cnpj: 'cnpj' } },
            ],
          },
          {
            connection: 'gestao_time_promo',
            tabelas: [
              {
                table: 'colaboradores',
                colunas: { name: 'nome_completo', cpf: 'cpf', email: 'email' },
              },
            ],
          },
        ];

        const matches: Record<string, unknown>[] = [];
        const fontesComErro: { connection: string; table: string; erro: string }[] = [];
        let bancosPesquisados = 0;
        const bancosVistos = new Set<string>();

        for (const origem of ORIGENS_IDENTIDADE) {
          let client: ReturnType<typeof getExternalClient>;
          try {
            client = getExternalClient(origem.connection);
          } catch (e) {
            for (const t of origem.tabelas)
              fontesComErro.push({
                connection: origem.connection,
                table: t.table,
                erro: e instanceof Error ? e.message : 'conexão indisponível',
              });
            continue;
          }
          bancosVistos.add(origem.connection);
          for (const tabela of origem.tabelas) {
            const coluna = (tabela.colunas as Record<string, string>)[tipo];
            if (!coluna) continue;
            // CNPJ/CPF/telefone: compara só dígitos quando a coluna guarda máscara.
            const filtro =
              tipo === 'cnpj' || tipo === 'cpf' || tipo === 'phone'
                ? soDigitos
                : tipo === 'email'
                  ? consulta.toLowerCase()
                  : consulta;
            try {
              const { data, error } = await client
                .from(tabela.table)
                .select('*')
                .ilike(
                  coluna,
                  tipo === 'name'
                    ? `%${filtro.replace(/[\\%_]/g, '\\$&')}%`
                    : filtro.replace(/[\\%_]/g, '\\$&'),
                )
                .limit(25);
              if (error) {
                fontesComErro.push({
                  connection: origem.connection,
                  table: tabela.table,
                  erro: error.message,
                });
                continue;
              }
              for (const linha of (data ?? []) as Record<string, unknown>[]) {
                const valorColuna = String(linha[coluna] ?? '');
                matches.push({
                  source_db: origem.connection,
                  source_table: tabela.table,
                  source_id: String(linha.id ?? ''),
                  matched_value: valorColuna,
                  // Exato no campo-chave = 1.0; nome livre por trecho = 0.6.
                  confidence: tipo === 'name' ? 0.6 : 1,
                  // CPF, salário e dados bancários nunca saem desta ação.
                  fields: Object.fromEntries(
                    Object.entries(linha).filter(([campo]) => !CAMPOS_SENSIVEIS.has(campo)),
                  ),
                });
              }
            } catch (e) {
              fontesComErro.push({
                connection: origem.connection,
                table: tabela.table,
                erro: e instanceof Error ? e.message : 'falha na consulta',
              });
            }
          }
        }

        bancosPesquisados = bancosVistos.size;
        // Mais concreto primeiro: chave exata antes de nome por trecho.
        matches.sort((a, b) => Number(b.confidence) - Number(a.confidence));

        return new Response(
          JSON.stringify({
            query: consulta,
            query_type: tipo,
            matches,
            total_matches: matches.length,
            databases_searched: bancosPesquisados,
            fontes_com_erro: fontesComErro,
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }
      // â•â•â• ACTIONS: sync_status / toggle_sync / sync_to_cerebro â€” aba "Sync" â•â•â•
      // A aba chamava as tres desde sempre e levava 400 (nenhuma existia na edge).
      // A leitura usa a sessao do usuario (RLS de datahub_sync_state: select para
      // authenticated). A escrita usa `service_role` porque so ela pode alterar a
      // agenda, e porque a contagem de registros vem das origens externas.
      if (action === 'sync_status') {
        const { data: linhas, error: erroSync } = await supabase
          .from('datahub_sync_state')
          .select(
            'source_db, source_table, records_total, records_synced, last_sync_at, status, enabled, next_sync_at, error',
          )
          .order('source_db')
          .order('source_table');
        if (erroSync) {
          console.error('datahub-query sync_status:', erroSync);
          return new Response(JSON.stringify({ error: 'Falha ao ler o estado de sincronização' }), {
            status: 502,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        }
        const statuses = (linhas ?? []) as Record<string, unknown>[];
        const total = statuses.reduce((s, l) => s + Number(l.records_total ?? 0), 0);
        const sincronizados = statuses.reduce((s, l) => s + Number(l.records_synced ?? 0), 0);
        const ultimaExecucao = statuses.reduce<string | null>((maior, l) => {
          const v = typeof l.last_sync_at === 'string' ? l.last_sync_at : null;
          if (!v) return maior;
          return !maior || v > maior ? v : maior;
        }, null);
        return new Response(
          JSON.stringify({
            configured_count: statuses.filter((l) => l.enabled === true).length,
            total_records: total,
            synced_records: sincronizados,
            last_run_at: ultimaExecucao,
            statuses,
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      if (action === 'toggle_sync') {
        const origem = String((body as Record<string, unknown>).source_db ?? '').trim();
        const tabela = String((body as Record<string, unknown>).source_table ?? '').trim();
        const habilitar = (body as Record<string, unknown>).enabled;
        if (!origem || !tabela || typeof habilitar !== 'boolean') {
          return new Response(
            JSON.stringify({ error: 'source_db, source_table e enabled são obrigatórios' }),
            {
              status: 400,
              headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
            },
          );
        }
        const admin = createClient(
          requireEnv('SUPABASE_URL'),
          requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
          {
            auth: { persistSession: false },
          },
        );
        const { data: atualizadas, error: erroToggle } = await admin
          .from('datahub_sync_state')
          .update({ enabled: habilitar })
          .eq('source_db', origem)
          .eq('source_table', tabela)
          .select('source_db, source_table, enabled');
        if (erroToggle) {
          console.error('datahub-query toggle_sync:', erroToggle);
          return new Response(JSON.stringify({ error: 'Falha ao alterar a sincronização' }), {
            status: 502,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        }
        if (!atualizadas || atualizadas.length === 0) {
          return new Response(JSON.stringify({ error: 'Origem/tabela não configurada' }), {
            status: 404,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ ok: true, atualizadas }), {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }

      if (action === 'sync_to_cerebro') {
        const admin = createClient(
          requireEnv('SUPABASE_URL'),
          requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
          {
            auth: { persistSession: false },
          },
        );

        // Conta os registros de cada entidade na origem (ao vivo, via ENTITY_MAPPINGS).
        const alvos = Object.entries(ENTITY_MAPPINGS).map(([entidade, mapa]) => ({
          entidade,
          connection: mapa.primary.connection,
          table: mapa.primary.table,
          filter: mapa.primary.filter,
        }));

        const resumo: { entidade: string; total: number; erro?: string }[] = [];
        for (const alvo of alvos) {
          const linhaBase = {
            source_db: alvo.connection,
            // cliente, fornecedor e transportadora leem a mesma `companies`: sem a entidade na
            // chave, o upsert de um sobrescreve o total do outro.
            source_table: `${alvo.table}:${alvo.entidade}`,
            next_sync_at: null,
          };
          try {
            const client = getExternalClient(alvo.connection);
            let consulta = client.from(alvo.table).select('*', { count: 'exact', head: true });
            if (alvo.filter) consulta = applyStaticFilter(consulta, alvo.filter);
            const { count, error } = await consulta;
            if (error) throw new Error(error.message);
            const total = count ?? 0;
            await admin.from('datahub_sync_state').upsert(
              {
                ...linhaBase,
                records_total: total,
                last_sync_at: new Date().toISOString(),
                status: 'pending',
                error: null,
              },
              { onConflict: 'source_db,source_table' },
            );
            resumo.push({ entidade: alvo.entidade, total });
          } catch (e) {
            const mensagem = e instanceof Error ? e.message : 'falha ao contar';
            await admin
              .from('datahub_sync_state')
              .upsert(
                { ...linhaBase, status: 'failed', error: mensagem },
                { onConflict: 'source_db,source_table' },
              );
            resumo.push({ entidade: alvo.entidade, total: 0, erro: mensagem });
          }
        }

        // Só mede o total de cada origem. Não existe rotina que copie os registros para o Super
        // Cérebro (o cadastro é do sistema dono), então a resposta não promete ingestão.
        const comErro = resumo.filter((r) => r.erro).length;
        return new Response(
          JSON.stringify({
            ok: comErro < resumo.length,
            medidas: resumo.length - comErro,
            com_erro: comErro,
            resumo,
            mensagem:
              comErro === 0
                ? `Totais medidos em ${resumo.length} origens.`
                : `Totais medidos em ${resumo.length - comErro} de ${resumo.length} origens; ${comErro} não responderam.`,
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }
      // ═══ ACTION: list_tables — List tables per connection ═══
      // ═══ ACTION: read_config — regras de negocio (fonte dos fatos institucionais) ═══
      if (action === 'read_config') {
        const chaves = Array.isArray(body.chaves) ? (body.chaves as string[]) : null;
        try {
          // A RPC já devolve só a lista fixa de chaves (no máximo 18); `chaves` filtra em memória.
          const resumo = await lerResumoSingu();
          const regras: Record<string, string> = {};
          const descricoes: Record<string, string> = {};
          for (const [chave, linha] of Object.entries(resumo.regras)) {
            if (chaves && chaves.length > 0 && !chaves.includes(chave)) continue;
            regras[chave] = linha.valor;
            if (linha.descricao) descricoes[chave] = linha.descricao;
          }
          return new Response(
            JSON.stringify({
              regras,
              descricoes,
              total: Object.keys(regras).length,
              fonte: 'bancodadosclientes.rpc:fator_x_resumo_institucional',
            }),
            { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
          );
        } catch (error) {
          console.error('datahub-query read_config:', error);
          // `motivo` sai de `motivoResumo` ou das mensagens fixas de `buscarResumoSingu`: a aba mostra a causa.
          const motivo = error instanceof Error ? error.message : String(error);
          return new Response(JSON.stringify({ error: 'Singu indisponível', motivo }), {
            status: 502,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        }
      }

      // ═══ ACTION: list_tables ═══
      if (action === 'list_tables') {
        const tables: Record<string, string[]> = {};
        for (const [_connId, mapping] of Object.entries(ENTITY_MAPPINGS)) {
          const conn = mapping.primary.connection;
          if (!tables[conn]) tables[conn] = [];
          const tbl = mapping.primary.table;
          if (!tables[conn].includes(tbl)) tables[conn].push(tbl);
          if (mapping.secondary) {
            for (const sec of mapping.secondary) {
              if (!tables[conn].includes(sec.table)) tables[conn].push(sec.table);
            }
          }
        }
        return new Response(JSON.stringify({ tables }), {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }

      // ═══ ACTION: stats — Aggregate stats ═══
      if (action === 'stats') {
        let totalRecords = 0;
        const tableSet = new Set<string>();
        for (const [, mapping] of Object.entries(ENTITY_MAPPINGS)) {
          try {
            const client = getExternalClient(mapping.primary.connection);
            let q = client.from(mapping.primary.table).select('id', { count: 'exact', head: true });
            if (mapping.primary.filter) q = applyStaticFilter(q, mapping.primary.filter);
            const { count } = await q;
            totalRecords += count ?? 0;
            tableSet.add(mapping.primary.table);
          } catch {
            /* skip */
          }
        }
        return new Response(
          JSON.stringify({
            databases: Object.keys(CONNECTION_REGISTRY).length,
            tables: tableSet.size,
            records: totalRecords,
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      return new Response(
        JSON.stringify({
          error: 'Invalid action',
          available: [
            'test_connections',
            'list_entities',
            'query_entity',
            'update_field',
            'batch_update',
            'create_record',
            'delete_record',
            'summarize_conversation',
            'natural_language_query',
            'table_qa',
            'list_rls_policies',
            'health_check',
            'list_tables',
            'stats',
            'read_config',
          ],
        }),
        { status: 400, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
      );
    } catch (error: unknown) {
      console.error('datahub-query error:', error);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
      });
    }
  }),
);
