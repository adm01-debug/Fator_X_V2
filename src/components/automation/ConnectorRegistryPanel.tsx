import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { CheckCircle, XCircle, Link2, Loader2, Unlink } from 'lucide-react';
import {
  listConnectors,
  listInstances,
  connectService,
  disconnectService,
  BUILTIN_CONNECTORS,
  type ConnectorDefinition,
  type ConnectorInstance,
} from '@/services/connectorRegistryService';
import { toast } from 'sonner';

export function ConnectorRegistryPanel() {
  const [connectors, setConnectors] = useState<ConnectorDefinition[]>([]);
  const [instances, setInstances] = useState<ConnectorInstance[]>([]);
  const [, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [alvo, setAlvo] = useState<ConnectorDefinition | null>(null);
  const [nomeInstancia, setNomeInstancia] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const recarregar = useCallback(async () => {
    const [c, i] = await Promise.all([listConnectors(), listInstances()]);
    setConnectors(c);
    setInstances(i);
    setErro(null);
  }, []);

  useEffect(() => {
    recarregar()
      .catch((e) =>
        setErro(e instanceof Error ? e.message : 'Não foi possível carregar os conectores.'),
      )
      .finally(() => setLoading(false));
  }, [recarregar]);

  // O painel listava os conectores e dizia "conectado/desconectado" sem nenhuma
  // acao: `connectService`/`disconnectService` existiam no servico e ninguem
  // chamava. Agora o cartao conecta (cria a instancia) e desconecta.
  const conectar = async () => {
    if (!alvo) return;
    const nome = nomeInstancia.trim() || alvo.name;
    setOcupado(true);
    try {
      await connectService(alvo.id, nome);
      await recarregar();
      toast.success(`${alvo.name} conectado como "${nome}".`);
      setAlvo(null);
      setNomeInstancia('');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível conectar.');
    } finally {
      setOcupado(false);
    }
  };

  const desconectar = async (instancia: ConnectorInstance) => {
    setOcupado(true);
    try {
      await disconnectService(instancia.id);
      await recarregar();
      toast.success(`"${instancia.name}" desconectado.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível desconectar.');
    } finally {
      setOcupado(false);
    }
  };

  const displayConnectors =
    connectors.length > 0 ? connectors : (BUILTIN_CONNECTORS as unknown as ConnectorDefinition[]);
  const connectedIds = new Set(
    instances.filter((i) => i.status === 'connected').map((i) => i.connector_id),
  );

  return (
    <div className="space-y-6">
      {erro && (
        <div className="flex items-center justify-between rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2">
          <p className="text-body-sm text-destructive" role="alert">
            {erro}
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setErro(null);
              recarregar().catch((e) =>
                setErro(e instanceof Error ? e.message : 'Ainda não foi possível carregar.'),
              );
            }}
          >
            Tentar de novo
          </Button>
        </div>
      )}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {[
          { label: 'Conectores', value: displayConnectors.length, color: 'hsl(var(--nexus-blue))' },
          {
            label: 'Conectados',
            value: instances.filter((i) => i.status === 'connected').length,
            color: 'hsl(var(--nexus-emerald))',
          },
          {
            label: 'Uso Total',
            value: instances.reduce((s, i) => s + i.usage_count, 0),
            color: 'hsl(var(--nexus-purple))',
          },
        ].map((s, i) => (
          <Card key={i} className="bg-card border-border">
            <CardContent className="p-4 text-center">
              <p className="text-2xl font-bold" style={{ color: s.color }}>
                {s.value}
              </p>
              <p className="text-meta text-muted-foreground">{s.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {displayConnectors.map((conn) => {
          const isConnected = connectedIds.has(conn.id);
          return (
            <Card
              key={conn.slug}
              className="bg-card border-border hover:border-primary/50 transition-colors"
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">{conn.icon}</span>
                    <div>
                      <p className="font-semibold text-body-sm">{conn.name}</p>
                      <Badge variant="outline" className="text-meta border-border">
                        {conn.category}
                      </Badge>
                    </div>
                  </div>
                  {isConnected ? (
                    <CheckCircle size={18} className="text-nexus-emerald" />
                  ) : (
                    <XCircle size={18} className="text-muted-foreground" />
                  )}
                </div>
                <p className="text-meta text-muted-foreground mb-3 line-clamp-2">
                  {conn.description}
                </p>
                <div className="flex items-center justify-between text-meta text-muted-foreground">
                  <span>{conn.operations.length} operações</span>
                  <span>{conn.auth_type}</span>
                  {conn.supports_webhooks && (
                    <Badge variant="outline" className="text-meta border-border">
                      Webhook
                    </Badge>
                  )}
                </div>
                {(() => {
                  const conectadas = instances.filter((i) => i.connector_id === conn.id);
                  return (
                    <div className="mt-3 pt-3 border-t border-border/40 space-y-2">
                      {conectadas.map((inst) => (
                        <div key={inst.id} className="flex items-center justify-between gap-2">
                          <span className="text-meta truncate">{inst.name}</span>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-meta"
                            disabled={ocupado}
                            onClick={() => desconectar(inst)}
                          >
                            <Unlink className="h-3 w-3 mr-1" />
                            Desconectar
                          </Button>
                        </div>
                      ))}
                      <Button
                        size="sm"
                        variant={isConnected ? 'ghost' : 'outline'}
                        className="w-full"
                        disabled={ocupado}
                        onClick={() => {
                          setAlvo(conn);
                          setNomeInstancia(conn.name);
                        }}
                      >
                        <Link2 className="h-3.5 w-3.5 mr-1.5" />
                        {isConnected ? 'Conectar outra conta' : 'Conectar'}
                      </Button>
                    </div>
                  );
                })()}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Dialog open={alvo !== null} onOpenChange={(aberto) => !aberto && setAlvo(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Conectar {alvo?.name}</DialogTitle>
            <DialogDescription>
              Cria uma instância deste conector. As credenciais ficam no cofre; aqui só o nome de
              exibição.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="nome-instancia">Nome da instância</Label>
            <Input
              id="nome-instancia"
              value={nomeInstancia}
              onChange={(e) => setNomeInstancia(e.target.value)}
              placeholder={alvo?.name}
              onKeyDown={(e) => {
                if (e.key === 'Enter') conectar();
              }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAlvo(null)} disabled={ocupado}>
              Cancelar
            </Button>
            <Button onClick={conectar} disabled={ocupado}>
              {ocupado ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Link2 className="h-4 w-4 mr-2" />}
              Conectar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
