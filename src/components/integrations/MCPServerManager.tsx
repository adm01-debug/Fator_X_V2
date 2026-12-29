/**
 * MCP Server Manager — Registrar, conectar e testar MCP servers.
 * A listagem usa fromTable(); adicionar, remover e reconectar passam pelo registro MCP.
 */
import { logger } from '@/lib/logger';
import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { fromTable } from '@/lib/supabaseExtended';
import { reconnectMCPServer, registerMCPServer, removeMCPServer } from '@/lib/mcp/mcpRegistry';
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

// O erro do PostgREST é um objeto com `message`, nem sempre instância de Error.
const mensagem = (err: unknown) => (err as { message?: string })?.message ?? String(err);

export function MCPServerManager() {
  const [servers, setServers] = useState<MCPServer[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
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
      setLoadError(false);
    } catch (err) {
      logger.error('Failed to load MCP servers:', err);
      toast.error(`Erro ao carregar MCP servers: ${mensagem(err)}`);
      setLoadError(true);
    }
    setLoading(false);
  }

  async function addServer() {
    if (!newName || !newUrl) return;
    setAdding(true);
    try {
      const server = await registerMCPServer({ name: newName, url: newUrl });
      if (server.status === 'error') {
        toast.error(`MCP server salvo, mas a conexão falhou: ${server.error}`);
      }
      setNewName('');
      setNewUrl('');
      await loadServers();
    } catch (err) {
      logger.error('Failed to add MCP server:', err);
      toast.error(`Erro ao adicionar MCP server: ${mensagem(err)}`);
    }
    setAdding(false);
  }

  async function removeServer(id: string) {
    try {
      await removeMCPServer(id);
    } catch (err) {
      logger.error('Failed to remove MCP server:', err);
      toast.error(`Erro ao remover MCP server: ${mensagem(err)}`);
    }
    await loadServers();
  }

  async function reconnect(id: string) {
    setReconnectingId(id);
    try {
      await reconnectMCPServer(id);
      await loadServers();
    } catch (err) {
      logger.error('Failed to reconnect MCP server:', err);
      toast.error(`Erro ao reconectar MCP server: ${mensagem(err)}`);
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
          aria-label="Adicionar MCP server"
        >
          {adding ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
        </Button>
      </div>

      {loading ? (
        <div className="text-meta text-muted-foreground text-center py-4">Carregando...</div>
      ) : loadError && servers.length === 0 ? (
        <div role="alert" className="text-meta text-destructive text-center py-8">
          Não foi possível carregar os MCP servers. Recarregue a página para tentar de novo.
        </div>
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
                  aria-label={'Remover ' + s.name}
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
