/**
 * WebhookDeliveriesPanel — primeira tela de `webhook_delivery_logs`, tabela
 * declarada no schema e que nenhuma página lia (medido em 17/12/2026).
 *
 * `/webhook-events` mostrava o evento que o sistema produziu; não mostrava se a
 * entrega ao endpoint do cliente deu certo. Webhook que falha em silêncio é o
 * tipo de defeito que só aparece quando o cliente reclama.
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Loader2, RefreshCw, Send } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { EstadoObjetoBanco } from '@/components/shared/EstadoObjetoBanco';
import { useWorkspaceId } from '@/hooks/use-data';
import {
  listarEntregasWebhook,
  situacaoEntrega,
  type SituacaoEntrega,
} from '@/services/deliveryFailuresService';
import { cn } from '@/lib/utils';

const ROTULO: Record<SituacaoEntrega, string> = {
  entregue: 'entregue',
  falhou: 'falhou',
  em_retentativa: 'em retentativa',
};

function quando(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR');
}

export function WebhookDeliveriesPanel() {
  const { data: workspaceId } = useWorkspaceId();
  const [apenasFalhas, setApenasFalhas] = useState(false);

  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ['webhook-deliveries', workspaceId, apenasFalhas],
    queryFn: () => listarEntregasWebhook(workspaceId as string, apenasFalhas),
    enabled: Boolean(workspaceId),
    retry: false,
  });

  const linhas = data?.linhas ?? [];
  const temDado = data?.disponibilidade === 'ok' && linhas.length > 0;
  const falhas = linhas.filter((e) => situacaoEntrega(e) !== 'entregue').length;

  return (
    <div className="nexus-card">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
          <Send className="h-4 w-4 text-nexus-cyan" /> Entregas de webhook
          {temDado && (
            <>
              <Badge variant="outline" className="text-meta">
                {linhas.length}
              </Badge>
              {falhas > 0 && (
                <Badge variant="destructive" className="text-meta">
                  {falhas} sem entrega
                </Badge>
              )}
            </>
          )}
        </h3>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Switch
              id="entregas-falhas"
              checked={apenasFalhas}
              onCheckedChange={setApenasFalhas}
            />
            <Label htmlFor="entregas-falhas" className="text-meta text-muted-foreground">
              só falhas
            </Label>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            aria-label="Recarregar entregas de webhook"
          >
            {isFetching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>

      <EstadoObjetoBanco
        objeto={data?.objeto ?? 'webhook_delivery_logs'}
        carregando={!workspaceId || isLoading}
        erro={error}
        disponibilidade={data?.disponibilidade}
        vazio={data?.disponibilidade === 'ok' && linhas.length === 0}
        acao="ler as entregas"
        textoVazio={
          apenasFalhas
            ? 'Nenhuma entrega sem sucesso. Falha de entrega aparece aqui com o código e o erro.'
            : 'Nenhuma entrega registrada ainda.'
        }
      />

      {temDado && (
        <ul className="divide-y divide-border">
          {linhas.map((e) => {
            const situacao = situacaoEntrega(e);
            return (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-body-sm font-medium text-foreground truncate">
                    {e.event ?? 'evento não identificado'}
                  </p>
                  <p className="text-meta text-muted-foreground break-words">
                    {e.status_code !== null ? `HTTP ${e.status_code}` : 'sem resposta'}
                    {e.duration_ms !== null ? ` · ${e.duration_ms} ms` : ''}
                    {` · ${e.attempts} tentativa${e.attempts === 1 ? '' : 's'}`}
                    {` · ${quando(e.delivered_at ?? e.created_at)}`}
                    {e.error_message ? ` · ${e.error_message}` : ''}
                  </p>
                </div>
                <Badge
                  variant={situacao === 'entregue' ? 'outline' : 'destructive'}
                  className={cn('text-meta shrink-0')}
                >
                  {ROTULO[situacao]}
                </Badge>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
