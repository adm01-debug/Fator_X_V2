import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { CheckCircle, XCircle } from 'lucide-react';
import {
  listConnectors,
  listInstances,
  disconnectService,
  checkAllHealth,
  BUILTIN_CONNECTORS,
  type ConnectorDefinition,
  type ConnectorHealth,
  type ConnectorInstance,
} from '@/services/connectorRegistryService';
import { ConectarServicoDialog } from './ConectarServicoDialog';
import { toast } from 'sonner';

const SAUDE_ROTULO: Record<ConnectorHealth['status'], string> = {
  healthy: 'Respondendo',
  degraded: 'Respondeu com erro',
  down: 'Sem resposta',
  unknown: 'Sem medição',
};

// O Bitrix24 está aposentado: aparece no catálogo, mas não aceita conexão nova.
const APOSENTADOS = new Set(['bitrix24']);

export function ConnectorRegistryPanel() {
  const [connectors, setConnectors] = useState<ConnectorDefinition[]>([]);
  const [instances, setInstances] = useState<ConnectorInstance[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [conectando, setConectando] = useState<ConnectorDefinition | null>(null);
  const [saude, setSaude] = useState<ConnectorHealth[] | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const [c, i] = await Promise.all([listConnectors(), listInstances()]);
      setConnectors(c);
      setInstances(i);
      setLoadError(null);
    } catch (e) {
      setLoadError(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const executar = async (acao: () => Promise<void>, falhou: string) => {
    setOcupado(true);
    try {
      await acao();
      await carregar();
    } catch (e) {
      toast.error(falhou, { description: e instanceof Error ? e.message : 'Erro desconhecido' });
    } finally {
      setOcupado(false);
    }
  };

  if (loading) return <p className="text-meta text-muted-foreground">Carregando conectores…</p>;
  if (loadError) {
    return (
      <QueryErrorState
        error={loadError}
        title="Não foi possível carregar os conectores"
        onRetry={() => void carregar()}
      />
    );
  }

  const semCadastro = connectors.length === 0;
  // Cadastrar o primeiro conector não pode esconder o resto do catálogo.
  const cadastrados = new Set(connectors.map((c) => c.slug));
  const displayConnectors: ConnectorDefinition[] = [
    ...connectors,
    ...BUILTIN_CONNECTORS.filter((c) => !cadastrados.has(c.slug)).map((c) => ({
      ...c,
      id: '',
      created_at: '',
      updated_at: '',
    })),
  ];
  // `error` = conexão ligada cujo serviço não respondeu na última verificação.
  const ligadas = instances.filter((i) => i.status === 'connected' || i.status === 'error');

  return (
    <div className="space-y-6">
      {semCadastro && (
        <p className="text-meta text-muted-foreground">
          Nenhum conector cadastrado. Abaixo está o catálogo de modelos do sistema: nenhum deles está
          conectado.
        </p>
      )}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {[
          {
            label: 'No catálogo',
            value: displayConnectors.length,
            color: 'hsl(var(--nexus-blue))',
          },
          {
            label: 'Conectados',
            value: ligadas.length,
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

      {ligadas.length > 0 && (
        <div className="space-y-2">
          <Button
            size="sm"
            variant="outline"
            disabled={ocupado}
            onClick={() =>
              void executar(
                async () => setSaude(await checkAllHealth()),
                'Não foi possível verificar a saúde',
              )
            }
          >
            Verificar saúde
          </Button>
          {saude?.map((s) => (
            <p key={s.name} className="text-meta text-muted-foreground">
              {s.name}: {SAUDE_ROTULO[s.status]}
              {s.response_time_ms !== null && ` em ${s.response_time_ms} ms`}
              {s.error && ` (${s.error})`}
            </p>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {displayConnectors.map((conn) => {
          const conexoes = conn.id ? ligadas.filter((i) => i.connector_id === conn.id) : [];
          const isConnected = conexoes.length > 0;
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
                {conexoes.map((i) => (
                  <div
                    key={i.id}
                    className="mt-3 flex items-center justify-between gap-2 text-meta"
                  >
                    <span className="truncate">
                      {i.name}
                      {i.status === 'error' && ' · sem resposta na última verificação'}
                    </span>
                    <ConfirmDialog
                      trigger={
                        <Button size="sm" variant="ghost" disabled={ocupado}>
                          Desconectar
                        </Button>
                      }
                      title={`Desconectar “${i.name}”?`}
                      description="A conexão deixa de valer, mas o histórico de uso continua guardado."
                      confirmLabel="Desconectar"
                      onConfirm={() =>
                        void executar(async () => {
                          await disconnectService(i.id);
                          toast.success('Conexão desligada', { description: i.name });
                        }, 'Não foi possível desconectar')
                      }
                    />
                  </div>
                ))}
                {APOSENTADOS.has(conn.slug) ? (
                  <p className="mt-3 text-meta text-muted-foreground">
                    Aposentado: não aceita conexão nova.
                  </p>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-3"
                    onClick={() => setConectando(conn)}
                  >
                    Conectar
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <ConectarServicoDialog
        conector={conectando}
        onClose={() => setConectando(null)}
        onConectado={() => void carregar()}
      />
    </div>
  );
}
