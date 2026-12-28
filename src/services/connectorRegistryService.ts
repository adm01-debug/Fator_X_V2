/**
 * Nexus Agents Studio — Connector Registry Service
 */

import { supabaseExternal } from '@/integrations/supabase/externalClient';

export type {
  ConnectorCategory,
  ConnectorStatus,
  ConnectorAuthType,
  ConnectorOperation,
  ConnectorDefinition,
  ConnectorInstance,
  ConnectorHealth,
} from './types/connectorRegistryTypes';

import type {
  ConnectorCategory,
  ConnectorStatus,
  ConnectorAuthType,
  ConnectorDefinition,
  ConnectorInstance,
  ConnectorHealth,
} from './types/connectorRegistryTypes';
import { BUILTIN_CONNECTORS } from './presets/connectorPresets';
import { asJson } from '@/lib/supabaseExtended';
import { carimboDoInquilino } from '@/lib/inquilino';

/* ── Registry CRUD ── */

export async function listConnectors(filters?: {
  category?: ConnectorCategory;
  status?: ConnectorStatus;
  auth_type?: ConnectorAuthType;
  search?: string;
  has_webhooks?: boolean;
}): Promise<ConnectorDefinition[]> {
  let query = supabaseExternal
    .from('connector_registry')
    .select('*')
    .order('name', { ascending: true });
  if (filters?.category) query = query.eq('category', filters.category);
  if (filters?.status) query = query.eq('status', filters.status);
  if (filters?.auth_type) query = query.eq('auth_type', filters.auth_type);
  if (filters?.has_webhooks) query = query.eq('supports_webhooks', true);
  if (filters?.search) query = query.ilike('name', `%${filters.search}%`);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as unknown as ConnectorDefinition[];
}

export async function getConnector(id: string): Promise<ConnectorDefinition | null> {
  const { data, error } = await supabaseExternal
    .from('connector_registry')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as ConnectorDefinition | null;
}

export async function getConnectorBySlug(slug: string): Promise<ConnectorDefinition | null> {
  const { data, error } = await supabaseExternal
    .from('connector_registry')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as ConnectorDefinition | null;
}

/* ── Instance Management ── */

export async function connectService(
  connectorId: string,
  name: string,
  credentialId?: string,
  config?: Record<string, unknown>,
): Promise<ConnectorInstance> {
  const carimbo = await carimboDoInquilino();
  const { data, error } = await supabaseExternal
    .from('connector_instances')
    .insert({
      ...carimbo,
      connector_id: connectorId,
      name,
      credential_id: credentialId ?? null,
      config: asJson(config ?? {}),
      status: 'connected',
      created_by: carimbo.user_id,
    })
    .select()
    .single();
  if (error) throw error;
  return data as unknown as ConnectorInstance;
}

/** Desliga sem apagar: a instância fica guardada com o histórico de uso. */
export async function disconnectService(instanceId: string): Promise<void> {
  await updateInstanceStatus(instanceId, 'available');
}

/**
 * `connector_instances.connector_id` aponta para `connector_registry`, que nasce vazio: o modelo
 * do catálogo precisa virar um conector cadastrado antes de receber uma conexão.
 */
export async function registrarConectorDoCatalogo(slug: string): Promise<ConnectorDefinition> {
  const existente = await getConnectorBySlug(slug);
  if (existente) return existente;
  const modelo = BUILTIN_CONNECTORS.find((c) => c.slug === slug);
  if (!modelo) throw new Error(`Conector "${slug}" não existe no catálogo`);
  const { version, ...campos } = modelo;
  const { data, error } = await supabaseExternal
    .from('connector_registry')
    .insert({
      ...(await carimboDoInquilino()),
      ...campos,
      auth_config_schema: asJson(modelo.auth_config_schema),
      operations: asJson(modelo.operations),
      version: Number.parseInt(version, 10) || 1,
    })
    .select()
    .single();
  if (error) throw error;
  return data as unknown as ConnectorDefinition;
}

export async function listInstances(connectorId?: string): Promise<ConnectorInstance[]> {
  let query = supabaseExternal
    .from('connector_instances')
    .select('*')
    .order('created_at', { ascending: false });
  if (connectorId) query = query.eq('connector_id', connectorId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as unknown as ConnectorInstance[];
}

export async function updateInstanceStatus(
  instanceId: string,
  status: ConnectorStatus,
  healthResult?: Record<string, unknown>,
): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('connector_instances')
    .update(
      asJson({
        status,
        // Só uma medição feita agora mexe na última medição.
        ...(healthResult
          ? { last_health_check: new Date().toISOString(), health_check_result: healthResult }
          : {}),
        updated_at: new Date().toISOString(),
      }),
    )
    .eq('id', instanceId)
    .select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Conexão não encontrada ou sem permissão para alterar');
}

export async function recordUsage(instanceId: string): Promise<void> {
  const { data: existing, error } = await supabaseExternal
    .from('connector_instances')
    .select('usage_count')
    .eq('id', instanceId)
    .single();
  // Sem a leitura, o contador voltaria para 1.
  if (error) throw error;
  const { error: usageError } = await supabaseExternal
    .from('connector_instances')
    .update({
      usage_count: (existing?.usage_count ?? 0) + 1,
      last_used_at: new Date().toISOString(),
    })
    .eq('id', instanceId);
  if (usageError) throw usageError;
}

/* ── Health Checks ── */

export async function checkAllHealth(): Promise<ConnectorHealth[]> {
  const instances = (await listInstances()).filter(
    (i) => i.status === 'connected' || i.status === 'error',
  );
  const results: ConnectorHealth[] = [];
  for (const instance of instances) {
    const connector = await getConnector(instance.connector_id);
    if (!connector) continue;
    const health: ConnectorHealth = {
      connector_id: connector.id,
      name: `${connector.name} (${instance.name})`,
      status: 'unknown',
      response_time_ms: null,
      last_check: new Date().toISOString(),
      error: null,
      uptime_pct: null,
    };
    const endereco = connector.base_url + (connector.health_check_endpoint ?? '');
    // `{domain}`, `{server_url}`: endereço de modelo, sem servidor real para medir.
    if (connector.health_check_endpoint && !endereco.includes('{')) {
      const start = Date.now();
      try {
        const resp = await fetch(endereco, {
          method: 'GET',
          signal: AbortSignal.timeout(5000),
        });
        health.response_time_ms = Date.now() - start;
        health.status = resp.ok ? 'healthy' : 'degraded';
      } catch (e) {
        health.response_time_ms = Date.now() - start;
        health.status = 'down';
        health.error = e instanceof Error ? e.message : String(e);
      }
    } else {
      health.error = 'Este conector não tem endereço de verificação';
    }
    // Sem medição não há motivo para mudar o estado da conexão.
    if (health.status !== 'unknown') {
      await updateInstanceStatus(instance.id, health.status === 'healthy' ? 'connected' : 'error', {
        response_time_ms: health.response_time_ms,
        status: health.status,
      });
    }
    results.push(health);
  }
  return results;
}

/* ── Presets & Stats ── */

export { BUILTIN_CONNECTORS };

export async function getConnectorStats(): Promise<{
  total_connectors: number;
  connected: number;
  available: number;
  error_count: number;
  total_usage: number;
}> {
  const connectors = await listConnectors();
  const instances = await listInstances();
  return {
    total_connectors: connectors.length,
    connected: instances.filter((i) => i.status === 'connected').length,
    available: connectors.filter((c) => c.status === 'available').length,
    error_count: instances.filter((i) => i.status === 'error').length,
    total_usage: instances.reduce((s, i) => s + i.usage_count, 0),
  };
}
