/**
 * MCP Server Manager — Registrar, conectar e testar MCP servers.
 * Uses fromTable() since mcp_servers is not in generated types.
 */
import { carimboDoInquilino } from '@/lib/inquilino';
import { toast } from 'sonner';
import { logger } from '@/lib/logger';
import { useState, useEffect } from 'react';
import { fromTable } from '@/lib/supabaseExtended';
import { reconnectMCPServer } from '@/lib/mcp/mcpRegistry';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Plus, Trash2, RefreshCw, Loader2, Wrench } from 'lucide-react';

interface MCPServer {
  id: string;
  name: string;
  url: string;
  status: string;
  tools_discovered: Array<{ name: string; description: string }>;
  created_at: string;
}

function avisar(titulo: string, err: unknown) {
  logger.error(titulo, err);
  toast.error(titulo, { description: (err as { message?: string })?.message });
}

export function MCPServerManager() {
  const [servers, setServers] = useState<MCPServer[]>([]);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [adding, setAdding] = useState(false);
  const [reconnectingId, setReconnectingId] = useState<string | null>(null);

  useEffect(() => {
    loadServers();
  }, []);

  async function loadServers() {
    try {
      const { data, error } = await fromTable('mcp_servers')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setServers((data || []) as unknown as MCPServer[]);
    } catch (err) {
      avisar('Os servidores MCP não foram lidos', err);
    }
    setLoading(false);
  }

  async function addServer() {
    if (!newName || !newUrl) return;
    setAdding(true);
    try {
      const { error } = await fromTable('mcp_servers').insert({
        ...(await carimboDoInquilino()),
        name: newName,
        url: newUrl,
        status: 'disconnected',
        tools_discovered: [],
      });
      if (error) throw error;
      setNewName('');
      setNewUrl('');
      await loadServers();
    } catch (err) {
      avisar('O servidor MCP não foi cadastrado', err);
    }
    setAdding(false);
  }

  async function removeServer(id: string) {
    const { data, error } = await fromTable('mcp_servers').delete().eq('id', id).select('id');
    if (error || !data?.length) {
      avisar('O servidor MCP não foi removido', error ?? new Error('Sem permissão'));
    }
    await loadServers();
  }

  async function reconnect(id: string) {
    setReconnectingId(id);
    try {
      await reconnectMCPServer(id);
      await loadServers();
    } catch (err) {
      avisar('A reconexão falhou', err);
      await loadServers();
    }
    setReconnectingId(null);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Wrench className="w-5 h-5 text-primary" />
          <h3 className="text-body-sm font-bold text-foreground">MCP Servers</h3>
          <Badge variant="outline" className="text-meta">
            {servers.length} registrados
          </Badge>
        </div>
      </div>

      <div className="flex gap-2">
        <Input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Nome (ex: GitHub)"
          className="bg-secondary/50 border-border/50 text-meta h-8"
        />
        <Input
          value={newUrl}
          onChange={(e) => setNewUrl(e.target.value)}
          placeholder="URL do MCP server"
          className="bg-secondary/50 border-border/50 text-meta h-8 flex-1"
        />
        <Button
          onClick={addServer}
          disabled={adding || !newName || !newUrl}
          size="sm"
          className="h-8"
        >
          {adding ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
        </Button>
      </div>

      {loading ? (
        <div className="text-meta text-muted-foreground text-center py-4">Carregando...</div>
      ) : servers.length === 0 ? (
        <div className="text-meta text-muted-foreground text-center py-8 bg-secondary/30 rounded-lg">
          Nenhum MCP server registrado. Adicione acima para conectar a ferramentas externas.
        </div>
      ) : (
        <div className="space-y-2">
          {servers.map((s) => (
            <div
              key={s.id}
              className="bg-secondary/30 rounded-lg p-3 flex items-center justify-between"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-body-sm font-medium text-foreground">{s.name}</span>
                  <Badge
                    variant="outline"
                    className={`text-meta ${s.status === 'connected' ? 'border-nexus-emerald text-nexus-emerald' : ''}`}
                  >
                    {s.status}
                  </Badge>
                  {Array.isArray(s.tools_discovered) && s.tools_discovered.length > 0 && (
                    <span className="text-meta text-muted-foreground">
                      {s.tools_discovered.length} tools
                    </span>
                  )}
                </div>
                <span className="text-meta text-muted-foreground font-mono">{s.url}</span>
              </div>
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  aria-label={'Reconectar ' + s.name}
                  disabled={reconnectingId === s.id}
                  onClick={() => reconnect(s.id)}
                >
                  {reconnectingId === s.id ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3 h-3" />
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0 text-destructive"
                  onClick={() => removeServer(s.id)}
                >
                  <Trash2 className="w-3 h-3" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
