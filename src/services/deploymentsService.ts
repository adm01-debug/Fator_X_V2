/**
 * Nexus Agents Studio — Deployments Service
 * Multi-channel deploy: Widget, WhatsApp, Slack, API, Telegram
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { asJson } from '@/lib/supabaseExtended';
import { carimboDoInquilino } from '@/lib/inquilino';
import { getAgentWorkspaceId } from '@/services/agentsService';

// 'web_chat' e o valor que deploy_connections_channel_check aceita para o widget;
// 'widget' nao existe na constraint. Mantido para nao quebrar consumidores.
export type DeployChannel = 'widget' | 'web_chat' | 'api' | 'whatsapp' | 'slack' | 'telegram';

export interface DeployConnection {
  id: string;
  agent_id: string;
  channel: DeployChannel;
  status: 'active' | 'inactive' | 'error';
  config: Record<string, unknown>;
  api_key_hash?: string;
  created_at: string;
}

export async function listDeployments(agentId: string): Promise<DeployConnection[]> {
  const { data, error } = await supabaseExternal
    .from('deploy_connections')
    .select('*')
    .eq('agent_id', agentId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as unknown as DeployConnection[];
}

export async function createDeployment(
  agentId: string,
  channel: DeployChannel,
  config: Record<string, unknown>,
) {
  const insertData = {
    ...(await carimboDoInquilino(await getAgentWorkspaceId(agentId))),
    agent_id: agentId,
    channel,
    config,
    status: 'active',
  };
  const { data, error } = await supabaseExternal
    .from('deploy_connections')
    .insert(asJson(insertData))
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Espelha o canal do construtor em `deploy_connections`. Só ligar/desligar cria a linha que
 * falta; edição de configuração atualiza a que existe, para uma digitação não gerar várias.
 */
export async function sincronizarCanal(
  agentId: string,
  canal: { channel: string; enabled: boolean; config: Record<string, unknown> },
  criarSeFaltar: boolean,
): Promise<void> {
  const linha = { status: canal.enabled ? 'active' : 'inactive', config: asJson(canal.config) };
  const { data, error } = await supabaseExternal
    .from('deploy_connections')
    .update(linha)
    .eq('agent_id', agentId)
    .eq('channel', canal.channel)
    .select('id');
  if (error) throw error;
  if (data?.length || !criarSeFaltar) return;
  const { error: erroCriar } = await supabaseExternal.from('deploy_connections').insert({
    ...(await carimboDoInquilino(await getAgentWorkspaceId(agentId))),
    agent_id: agentId,
    channel: canal.channel,
    ...linha,
  });
  if (erroCriar) throw erroCriar;
}

export async function toggleDeployment(id: string, active: boolean) {
  const { error } = await supabaseExternal
    .from('deploy_connections')
    .update({ status: active ? 'active' : 'inactive' })
    .eq('id', id);

  if (error) throw error;
}

export async function deleteDeployment(id: string) {
  const { error } = await supabaseExternal.from('deploy_connections').delete().eq('id', id);
  if (error) throw error;
}

export function getWidgetSnippet(agentId: string): string {
  const baseUrl = import.meta.env.VITE_SUPABASE_URL;
  return `<script src="${baseUrl}/functions/v1/widget-proxy/widget/${agentId}.js" async></script>`;
}

export function getApiEndpoint(_agentId: string): string {
  return `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/widget-proxy/chat`;
}

export async function listDeployedAgents() {
  const { data, error } = await supabaseExternal
    .from('agents')
    .select('id, name, avatar_emoji, status, config, version, updated_at')
    .in('status', ['production', 'staging', 'monitoring']);
  if (error) throw error;
  if (!data) return [];

  const agentIds = data.map((a) => a.id);
  const { data: connections, error: connectionsError } = await supabaseExternal
    .from('deploy_connections')
    .select('agent_id, channel, status, message_count, last_message_at, error_message')
    .in('agent_id', agentIds);
  // Sem as conexões, todo canal sairia "inativo" com 0 mensagens.
  if (connectionsError) throw connectionsError;

  const connMap = new Map<string, Array<Record<string, unknown>>>();
  for (const c of connections || []) {
    if (!c.agent_id) continue;
    if (!connMap.has(c.agent_id)) connMap.set(c.agent_id, []);
    connMap.get(c.agent_id)!.push(c);
  }

  return data.map((a) => {
    const config = a.config as Record<string, unknown> | null;
    const configChannels = (config?.deploy_channels || []) as Array<{
      channel: string;
      name: string;
      enabled: boolean;
    }>;
    const liveConns = connMap.get(a.id) || [];
    return {
      id: a.id,
      name: a.name,
      emoji: a.avatar_emoji,
      status: a.status,
      version: `v${a.version}`,
      channels: configChannels
        .filter((c) => c.enabled)
        .map((c) => {
          const live = liveConns.find((lc) => lc.channel === c.channel);
          return {
            name: c.name || c.channel,
            status: (live?.status as string) || 'inactive',
            messages: (live?.message_count as number) || 0,
            lastMsg: live?.last_message_at as string | undefined,
            error: live?.error_message as string | undefined,
          };
        }),
      environment: (config?.deploy_environment as string) || 'production',
      updated: a.updated_at,
    };
  });
}
