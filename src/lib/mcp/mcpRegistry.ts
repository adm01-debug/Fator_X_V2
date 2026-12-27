/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — MCP Server Registry
 * ═══════════════════════════════════════════════════════════════
 * Manages registered MCP servers, their status, and tool discovery.
 * Persists to Supabase mcp_servers table.
 */

import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { NexusMCPClient, type MCPServer, type MCPTool } from './mcpClient';
import { asJson } from '@/lib/supabaseExtended';
import { carimboDoInquilino } from '@/lib/inquilino';

const clients = new Map<string, NexusMCPClient>();

/** A descoberta grava em `tools_discovered`; a tela e os agentes leem `tools`. */
function paraServidor(linha: unknown): MCPServer {
  const servidor = linha as MCPServer & { tools_discovered?: MCPTool[] | null };
  const descobertas = servidor.tools_discovered;
  return {
    ...servidor,
    tools: Array.isArray(descobertas) && descobertas.length > 0 ? descobertas : servidor.tools,
  };
}

/**
 * List all registered MCP servers for the workspace.
 */
export async function listMCPServers(): Promise<MCPServer[]> {
  const { data, error } = await supabaseExternal
    .from('mcp_servers')
    .select('*')
    .order('name', { ascending: true });

  if (error) throw error;
  return (data ?? []).map(paraServidor);
}

/**
 * Register a new MCP server.
 */
export async function registerMCPServer(server: {
  name: string;
  url: string;
  transport?: 'streamable-http' | 'sse';
}): Promise<MCPServer> {
  // Try to connect and discover tools
  const client = new NexusMCPClient(server.url);
  let tools: MCPTool[] = [];
  let status: MCPServer['status'];
  let errorMsg: string | undefined;

  try {
    const result = await client.connect();
    tools = result.tools;
    status = 'connected';
    clients.set(server.url, client);
  } catch (err) {
    status = 'error';
    errorMsg = err instanceof Error ? err.message : 'Connection failed';
  }

  const { data, error } = await supabaseExternal
    .from('mcp_servers')
    .insert({
      ...(await carimboDoInquilino()),
      name: server.name,
      url: server.url,
      transport: server.transport || 'streamable-http',
      status,
      tools_discovered: asJson(tools as unknown as Record<string, unknown>[]),
      error: errorMsg,
    })
    .select()
    .single();

  if (error) throw error;
  return paraServidor(data);
}

/**
 * Call a tool on a registered MCP server.
 */
export async function callMCPTool(
  serverUrl: string,
  toolName: string,
  args: Record<string, unknown>,
) {
  let client = clients.get(serverUrl);

  if (!client) {
    client = new NexusMCPClient(serverUrl);
    await client.connect();
    clients.set(serverUrl, client);
  }

  return client.callTool(toolName, args);
}

/**
 * Reconnect to a registered MCP server and rediscover its tools.
 *
 * Etapa 274 do `docs/qa/04-PLANO.md`: o status de um servidor inserido pela tela
 * ficava `disconnected` para sempre, porque so o insert era feito. Aqui e o
 * mesmo connect + discover + persistir de `registerMCPServer`, e o `clients` Map
 * e atualizado para `callMCPTool` nao reusar um client morto.
 */
export async function reconnectMCPServer(serverId: string): Promise<void> {
  const { data, error: readError } = await supabaseExternal
    .from('mcp_servers')
    .select('url')
    .eq('id', serverId)
    .single();

  if (readError) throw readError;

  const url = String((data as Record<string, unknown> | null)?.url ?? '');
  if (!url) throw new Error('MCP server sem URL');

  const client = new NexusMCPClient(url);
  let tools: MCPTool[] = [];
  // Todos os ramos de `try/catch` atribuem; o inicial era escrita sempre sobrescrita.
  let status: MCPServer['status'];
  let errorMsg: string | null = null;

  try {
    const result = await client.connect();
    tools = result.tools;
    status = 'connected';
    clients.set(url, client);
  } catch (err) {
    status = 'error';
    errorMsg = err instanceof Error ? err.message : 'Connection failed';
    clients.delete(url);
  }

  const { error } = await supabaseExternal
    .from('mcp_servers')
    .update({
      status,
      tools_discovered: asJson(tools as unknown as Record<string, unknown>[]),
      error: errorMsg,
    })
    .eq('id', serverId);

  if (error) throw error;
}

/**
 * Remove an MCP server.
 */
export async function removeMCPServer(serverId: string): Promise<void> {
  // A RLS filtra a linha sem devolver erro: zero linhas = nada foi removido.
  const { data, error } = await supabaseExternal
    .from('mcp_servers')
    .delete()
    .eq('id', serverId)
    .select('url');
  if (error) throw error;
  if (!data?.length) {
    throw new Error('Servidor não encontrado ou sem permissão para remover');
  }

  for (const { url } of data) if (url) clients.delete(url);
}

/**
 * Get all tools from all connected MCP servers.
 */
export async function getAllMCPTools(): Promise<
  Array<MCPTool & { serverName: string; serverUrl: string }>
> {
  const servers = await listMCPServers();
  const allTools: Array<MCPTool & { serverName: string; serverUrl: string }> = [];

  for (const server of servers) {
    if (server.status !== 'connected') continue;
    const tools = Array.isArray(server.tools) ? server.tools : [];
    for (const tool of tools) {
      allTools.push({
        ...tool,
        serverName: server.name,
        serverUrl: server.url,
      });
    }
  }

  return allTools;
}
