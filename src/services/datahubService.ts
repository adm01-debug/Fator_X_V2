/**
 * Nexus Agents Studio — DataHub Service
 * Cross-database queries, entity browser, MCP exposure.
 */
import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';
import { invokeWithRetry } from '@/lib/invokeWithRetry';

export async function streamInvoke(
  action: string,
  payload: Record<string, unknown>,
  onEvent: (event: string, data: unknown) => void,
) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');

  const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/datahub-query`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({ action, streaming: true, ...payload }),
  });

  if (!response.ok || !response.body) throw new Error(`Streaming failed: ${response.statusText}`);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';

    for (const part of parts) {
      const lines = part.split('\n');
      let event = 'message';
      let data = null;

      for (const line of lines) {
        if (line.startsWith('event: ')) event = line.slice(7);
        else if (line.startsWith('data: ')) {
          try {
            data = JSON.parse(line.slice(6));
          } catch (e) {
            logger.error('Error parsing SSE data in DataHub streamInvoke', e);
          }
        }
      }

      if (data) onEvent(event, data);
    }
  }
}

export async function queryEntity(
  entityType: string,
  filters?: Record<string, unknown>,
  limit = 20,
) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');

  const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/datahub-query`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({ action: 'query_entity', entity: entityType, filters, limit }),
  });

  if (!resp.ok) {
    logger.error('DataHub query failed', { status: resp.status, entity: entityType });
    throw new Error(`DataHub query failed: ${resp.status}`);
  }
  return resp.json();
}

export async function getEntityDetail(entityType: string, entityId: string) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');

  const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/datahub-query`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({ action: 'query_entity', entity: entityType, record_id: entityId }),
  });

  if (!resp.ok) {
    logger.error('Entity detail failed', { status: resp.status, entity: entityType, entityId });
    throw new Error(`Entity detail failed: ${resp.status}`);
  }
  return resp.json();
}

export async function getDatahubStats() {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');

  const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/datahub-query`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({ action: 'stats' }),
  });

  if (!resp.ok) return { databases: 0, tables: 0, records: 0 };
  return resp.json();
}

export async function testDatahubConnections() {
  // GUARD: leitura idempotente — retry só em erro transitório de edge (cold start/503).
  const { data, error } = await invokeWithRetry(supabaseExternal, 'datahub-query', {
    body: { action: 'test_connections' },
  });
  if (error) throw error;
  return data;
}

export async function listDatahubEntities() {
  // Sem retentativa: cada tentativa gasta a cota da edge e o erro já vem com motivo.
  const { data, error } = await invokeWithRetry(
    supabaseExternal,
    'datahub-query',
    { body: { action: 'list_entities' } },
    { retries: 0 },
  );
  if (error) throw error;
  return data;
}

export async function listDatahubTables() {
  const { data, error } = await invokeWithRetry(supabaseExternal, 'datahub-query', {
    body: { action: 'list_tables' },
  });
  if (error) throw error;
  return data;
}

/**
 * Regras de negocio (`config_regras_negocio`) da conexao `bancodadosclientes`.
 * Fonte dos fatos institucionais do Super Cerebro: chave -> valor.
 */
export async function readConfigRegrasNegocio(
  chaves?: string[],
): Promise<{ regras: Record<string, string>; descricoes?: Record<string, string>; total: number }> {
  const { data, error } = await invokeWithRetry(
    supabaseExternal,
    'datahub-query',
    { body: { action: 'read_config', chaves } },
    { retries: 0 },
  );
  if (error) {
    // A edge devolve 502 com `motivo` (função ausente, permissão, timeout); sem ler o corpo a aba
    // mostraria só "non-2xx status code" nas regras.
    const corpo = (await (error as { context?: Response }).context?.json?.().catch(() => null)) as
      { motivo?: string } | null | undefined;
    throw new Error(corpo?.motivo ?? error.message);
  }
  const bruto = (data ?? {}) as {
    regras?: Record<string, string>;
    descricoes?: Record<string, string>;
  };
  return {
    regras: bruto.regras ?? {},
    descricoes: bruto.descricoes,
    total: Object.keys(bruto.regras ?? {}).length,
  };
}

// ============================================================================
// HEALTH METRICS (T09 — DataHub Health tab)
// ============================================================================

export interface DatahubProjectHealth {
  project: string;
  ref: string;
  reachable: boolean;
  latency_ms: number | null;
  table_count: number | null;
  total_rows: number | null;
  error?: string;
  last_checked: string;
}

export interface DatahubHealthReport {
  timestamp: string;
  projects: DatahubProjectHealth[];
  overall_status: 'healthy' | 'degraded' | 'critical';
  reachable_count: number;
  total_count: number;
}

const DATAHUB_PROJECTS: Array<{ name: string; ref: string }> = [
  { name: 'bancodadosclientes', ref: 'pgxfvjmuubtbowutlide' },
  { name: 'supabaseExternal-fuchsia-kite', ref: 'doufsxqlfjyuvxuezpln' },
  { name: 'backupgiftstore', ref: 'rhqfnvvjdwvnulxybmrk' },
  { name: 'gestao_time_promo', ref: 'hncgwjbzdajfdztqgefe' },
];

// ============================================================================
// LIVE RLS POLICIES (next-frontier #5 — Permissions tab)
// ============================================================================

export interface RlsPolicy {
  table: string;
  name: string;
  cmd: string;
  roles: string[];
  using?: string;
  with_check?: string;
}

export interface RlsPolicyConnectionResult {
  ok: boolean;
  policies?: RlsPolicy[];
  error?: string;
  count?: number;
}

export interface RlsPolicyReport {
  timestamp: string;
  connections: Record<string, RlsPolicyConnectionResult>;
}

/**
 * Pulls live RLS policies from each external Supabase project via the
 * datahub-query Edge Function (action=list_rls_policies).
 *
 * Requires an `exec_sql` RPC with SECURITY DEFINER deployed on each
 * remote project that allows reading pg_policies. Connections without
 * the RPC return ok=false with a descriptive error — the UI handles
 * that gracefully.
 */
export async function getDatahubRlsPolicies(connection?: string): Promise<RlsPolicyReport> {
  const { data, error } = await invokeWithRetry(supabaseExternal, 'datahub-query', {
    body: { action: 'list_rls_policies', connection },
  });
  if (error) {
    logger.error('list_rls_policies failed', { error: error.message });
    throw error;
  }
  return data as RlsPolicyReport;
}

/**
 * Pings each DataHub project via the datahub-query Edge Function and
 * collects per-project health metrics. Used by the Health tab.
 */
export async function getDatahubHealth(): Promise<DatahubHealthReport> {
  const projects: DatahubProjectHealth[] = [];

  for (const proj of DATAHUB_PROJECTS) {
    const start = Date.now();
    try {
      // GUARD: leitura idempotente — retry evita marcar projeto como unreachable
      // por cold start/503 transitório da edge.
      const { data, error } = await invokeWithRetry(supabaseExternal, 'datahub-query', {
        body: { action: 'health_check', project_ref: proj.ref },
      });
      const latency = Date.now() - start;

      // GUARD: best-effort — o erro vira dado da linha (reachable: false + error).
      if (error) {
        projects.push({
          project: proj.name,
          ref: proj.ref,
          reachable: false,
          latency_ms: latency,
          table_count: null,
          total_rows: null,
          error: error.message,
          last_checked: new Date().toISOString(),
        });
        continue;
      }

      const result = data as Record<string, unknown>;
      // A edge responde 200 com `reachable: false` quando o banco não responde.
      const reachable = result?.reachable === true;
      projects.push({
        project: proj.name,
        ref: proj.ref,
        reachable,
        ...(reachable ? {} : { error: String(result?.error || 'Banco não respondeu') }),
        latency_ms: latency,
        table_count: typeof result?.table_count === 'number' ? result.table_count : null,
        total_rows: typeof result?.total_rows === 'number' ? result.total_rows : null,
        last_checked: new Date().toISOString(),
      });
    } catch (e) {
      projects.push({
        project: proj.name,
        ref: proj.ref,
        reachable: false,
        latency_ms: Date.now() - start,
        table_count: null,
        total_rows: null,
        error: e instanceof Error ? e.message : String(e),
        last_checked: new Date().toISOString(),
      });
    }
  }

  const reachableCount = projects.filter((p) => p.reachable).length;
  const totalCount = projects.length;
  const overallStatus: DatahubHealthReport['overall_status'] =
    reachableCount === totalCount
      ? 'healthy'
      : reachableCount >= totalCount / 2
        ? 'degraded'
        : 'critical';

  return {
    timestamp: new Date().toISOString(),
    projects,
    overall_status: overallStatus,
    reachable_count: reachableCount,
    total_count: totalCount,
  };
}

interface RespostaMcp {
  error?: { message?: string };
  result?: { content?: Array<{ text?: string }>; isError?: boolean };
}

function erroDaTool(resposta: RespostaMcp | null): string | null {
  const texto = resposta?.result?.content?.[0]?.text;
  if (!texto) return resposta?.result?.isError ? 'A ferramenta falhou sem dizer o motivo' : null;
  try {
    const corpo: unknown = JSON.parse(texto);
    if (corpo && typeof corpo === 'object' && 'error' in corpo && corpo.error) {
      return String(corpo.error);
    }
  } catch {
    // Texto que não é JSON é conteúdo normal da ferramenta.
  }
  return resposta?.result?.isError ? texto : null;
}

/**
 * Invoke a tool on the datahub-mcp-server Edge Function.
 * Extracted from DataHubPage to keep supabaseExternal calls in the service layer.
 */
export async function invokeDatahubMCPTool(
  toolName: string,
  args: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const { data, error } = await supabaseExternal.functions.invoke('datahub-mcp-server', {
    body: {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: toolName, arguments: args },
    },
  });

  if (error) throw error;
  const resposta = data as RespostaMcp;
  // O MCP responde 200 mesmo quando recusa: a falha vem no corpo.
  const falha = resposta?.error?.message ?? erroDaTool(resposta);
  if (falha) throw new Error(falha);
  return data as Record<string, unknown>;
}
