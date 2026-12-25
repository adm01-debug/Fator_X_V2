/**
 * SlackDlqItemsPanel — primeira tela da dead letter queue do Slack
 * (`slack_dispatch_dlq`), tabela declarada no schema e que nenhuma página lia
 * (medido em 17/12/2026).
 *
 * Importa porque é falha silenciosa: alerta que não chegou ao Slack para aqui
 * com o erro e a próxima tentativa, e ninguém via. A tela não reenvia — quem
 * reenvia é o worker, pelo `next_retry_at`; aqui o operador vê a fila e tira
 * dela o que não deve voltar.
 *
 * Convive com `src/components/slack/SlackDlqPanel.tsx`, que ja existia e mostra
 * os contadores agregados da view `slack_dlq_stats` com botoes de reprocessar e
 * descartar em lote. Este aqui lista os itens da tabela `slack_dlq` um a um —
 * qual mensagem parou, com que erro e em qual tentativa — e resolve item
 * isolado. Nomes distintos de proposito: o anterior nao mostra item nenhum.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AlertTriangle, Check, Inbox, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { useWorkspaceId } from '@/hooks/use-data';
import { mensagemErro } from '@/lib/postgrestAvailability';
import { EstadoObjetoBanco } from '@/components/shared/EstadoObjetoBanco';
import { listarDlqSlack, resolverItemDlq } from '@/services/deliveryFailuresService';
import { cn } from '@/lib/utils';

function quando(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR');
}

export function SlackDlqItemsPanel() {
  const { data: workspaceId } = useWorkspaceId();
  const [apenasPendentes, setApenasPendentes] = useState(true);
  const [resolvendo, setResolvendo] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ['slack-dlq', workspaceId, apenasPendentes],
    queryFn: () => listarDlqSlack(workspaceId as string, apenasPendentes),
    enabled: Boolean(workspaceId),
    retry: false,
  });

  const resolver = async (id: string) => {
    setResolvendo(id);
    try {
      await resolverItemDlq(id);
      toast.success('Item retirado da fila');
      await queryClient.invalidateQueries({ queryKey: ['slack-dlq'] });
    } catch (err) {
      toast.error(`Falha ao resolver: ${mensagemErro(err)}`);
    } finally {
      setResolvendo(null);
    }
  };

  const linhas = data?.linhas ?? [];
  const temDado = data?.disponibilidade === 'ok' && linhas.length > 0;

  return (
    <div className="nexus-card">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
          <Inbox className="h-4 w-4" className="h-4 w-4 text-nexus-amber" /> Fila de falhas de envio
          {temDado && (
            <Badge variant="destructive" className="text-meta">
              {linhas.length}
            </Badge>
          )}
        </h3>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Switch className="h-4 w-4"
              id="dlq-pendentes"
              checked={apenasPendentes}
              onCheckedChange={setApenasPendentes}
            />
            <Label htmlFor="dlq-pendentes" className="text-meta text-muted-foreground">
              só pendentes
            </Label>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            aria-label="Recarregar fila de falhas do Slack"
          >
            <RefreshCw className="h-4 w-4" className={cn('h-4 w-4', isFetching && 'animate-spin')} />
          </Button>
        </div>
      </div>

      <EstadoObjetoBanco className="h-4 w-4"
        objeto={data?.objeto ?? 'slack_dispatch_dlq'}
        carregando={!workspaceId || isLoading}
        erro={error}
        disponibilidade={data?.disponibilidade}
        vazio={data?.disponibilidade === 'ok' && linhas.length === 0}
        acao="ler a fila"
        textoVazio={
          apenasPendentes
            ? 'Nenhum envio pendente de retentativa. Alerta que falhar no Slack aparece aqui.'
            : 'Nenhum registro de falha de envio ao Slack.'
        }
      />

      {temDado && (
        <ul className="divide-y divide-border">
          {linhas.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-body-sm font-medium text-foreground flex items-center gap-2">
                  {item.alert_id ? `Alerta ${item.alert_id.slice(0, 8)}…` : 'Envio sem alerta'}
                  <Badge variant="outline" className="text-meta">
                    {item.attempts} tentativa{item.attempts === 1 ? '' : 's'}
                  </Badge>
                  {item.resolved_at && (
                    <Badge variant="secondary" className="text-meta">
                      resolvido
                    </Badge>
                  )}
                </p>
                <p className="text-meta text-muted-foreground break-words">
                  {item.error ? (
                    <>
                      <AlertTriangle className="h-4 w-4" className="h-3 w-3 inline mr-1" />
                      {item.error}
                    </>
                  ) : (
                    'sem mensagem de erro registrada'
                  )}
                  {' · '}próxima tentativa {quando(item.next_retry_at)}
                </p>
              </div>
              {!item.resolved_at && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void resolver(item.id)}
                  disabled={resolvendo === item.id}
                >
                  {resolvendo === item.id ? (
                    <Loader2 className="h-4 w-4" className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  <span className="ml-1">Resolver</span>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
