/**
 * CrmEventAutomationPanel — automação por eventos do CRM nativo.
 *
 * Substitui o painel de webhooks do Bitrix24: aqui o usuário escolhe qual
 * agente reage a cada evento de negócio do CRM (negócio criado, mudança de
 * estágio, contato criado...) e acompanha os últimos eventos despachados.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Trash2, Zap } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from '@/hooks/use-toast';
import { listAgents } from '@/lib/agentService';
import { cn } from '@/lib/utils';
import {
  CRM_EVENT_TYPES,
  deleteCrmEventRoute,
  listCrmEventRoutes,
  listRecentCrmEvents,
  toggleCrmEventRoute,
  upsertCrmEventRoute,
  type CrmEventType,
  type CrmEventRow,
} from '@/services/crmEventDispatch';

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pendente',
  routed: 'Roteado',
  no_route: 'Sem rota',
  failed: 'Falhou',
};

const STATUS_CLASS: Record<string, string> = {
  pending: 'text-muted-foreground',
  routed: 'text-nexus-emerald',
  no_route: 'text-nexus-amber',
  failed: 'text-destructive',
};

export function CrmEventAutomationPanel() {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['crm', 'event-routes'] });

  const routesQuery = useQuery({ queryKey: ['crm', 'event-routes'], queryFn: listCrmEventRoutes });
  const eventsQuery = useQuery({
    queryKey: ['crm', 'events'],
    queryFn: () => listRecentCrmEvents(30),
  });
  const agentsQuery = useQuery({
    queryKey: ['agents_for_crm_events'],
    queryFn: () => listAgents(),
  });

  const routes = routesQuery.data ?? [];
  const agents = agentsQuery.data ?? [];
  const events: CrmEventRow[] = eventsQuery.data ?? [];
  const agentById = new Map(agents.map((a) => [a.id, a.name]));

  const saveRoute = useMutation({
    mutationFn: (vars: { eventType: CrmEventType; agentId: string }) =>
      upsertCrmEventRoute(vars.eventType, vars.agentId, true),
    onSuccess: () => {
      invalidate();
      toast({ title: 'Rota salva' });
    },
    onError: (error: unknown) =>
      toast({
        title: 'Falha ao salvar rota',
        description: error instanceof Error ? error.message : String(error),
        variant: 'destructive',
      }),
  });

  const removeRoute = useMutation({
    mutationFn: deleteCrmEventRoute,
    onSuccess: () => {
      invalidate();
      toast({ title: 'Rota removida' });
    },
    onError: (error: unknown) =>
      toast({
        title: 'Falha ao remover rota',
        description: error instanceof Error ? error.message : String(error),
        variant: 'destructive',
      }),
  });

  const flipRoute = useMutation({
    mutationFn: (vars: { id: string; enabled: boolean }) =>
      toggleCrmEventRoute(vars.id, vars.enabled),
    onSuccess: invalidate,
    onError: (error: unknown) =>
      toast({
        title: 'Falha ao alterar rota',
        description: error instanceof Error ? error.message : String(error),
        variant: 'destructive',
      }),
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-body-sm">
            <Zap className="h-4 w-4 text-primary" aria-hidden="true" />
            Agentes por evento do CRM
          </CardTitle>
          <p className="text-meta text-muted-foreground">
            Escolha qual agente reage a cada evento de negócio. Sem agente, o evento fica registrado
            como &ldquo;sem rota&rdquo; na trilha abaixo.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          {routesQuery.isLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <Table className="w-full text-meta">
              <TableHeader className="border-b border-border/30">
                <TableRow>
                  <TableHead className="px-4 py-2 text-left font-medium uppercase tracking-wider text-muted-foreground">
                    Evento
                  </TableHead>
                  <TableHead className="px-4 py-2 text-left font-medium uppercase tracking-wider text-muted-foreground">
                    Agente
                  </TableHead>
                  <TableHead className="px-4 py-2 text-center font-medium uppercase tracking-wider text-muted-foreground">
                    Ativo
                  </TableHead>
                  <TableHead className="w-10 px-2 py-2" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {CRM_EVENT_TYPES.map((evt) => {
                  const route = routes.find((r) => r.event_type === evt.id);
                  return (
                    <TableRow key={evt.id} className="border-b border-border/20">
                      <TableCell className="px-4 py-3">
                        <div className="font-medium text-foreground">{evt.label}</div>
                        <div className="text-meta text-muted-foreground">{evt.description}</div>
                      </TableCell>
                      <TableCell className="px-4 py-3">
                        <Select
                          value={route?.agent_id ?? ''}
                          onValueChange={(agentId) =>
                            agentId && saveRoute.mutate({ eventType: evt.id, agentId })
                          }
                        >
                          <SelectTrigger className="w-56" aria-label={`Agente para ${evt.label}`}>
                            <SelectValue placeholder="Nenhum agente" />
                          </SelectTrigger>
                          <SelectContent>
                            {agents.map((a) => (
                              <SelectItem key={a.id} value={a.id}>
                                {a.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="px-4 py-3 text-center">
                        <Switch
                          checked={route?.is_enabled ?? false}
                          disabled={!route || flipRoute.isPending}
                          onCheckedChange={(enabled) =>
                            route && flipRoute.mutate({ id: route.id, enabled })
                          }
                          aria-label={`Ativar rota de ${evt.label}`}
                        />
                      </TableCell>
                      <TableCell className="px-2 py-3">
                        {route && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Remover rota de ${evt.label}`}
                            onClick={() => removeRoute.mutate(route.id)}
                            disabled={removeRoute.isPending}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-body-sm">Últimos eventos despachados</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {eventsQuery.isLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : events.length === 0 ? (
            <div className="py-8 text-center text-meta text-muted-foreground">
              Nenhum evento do CRM foi emitido ainda. Crie ou mova um negócio para ver a trilha.
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto">
              <Table className="w-full text-meta">
                <TableHeader className="sticky top-0 border-b border-border/30 bg-card">
                  <TableRow>
                    <TableHead className="px-4 py-2 text-left font-medium uppercase tracking-wider text-muted-foreground">
                      Evento
                    </TableHead>
                    <TableHead className="px-4 py-2 text-left font-medium uppercase tracking-wider text-muted-foreground">
                      Registro
                    </TableHead>
                    <TableHead className="px-4 py-2 text-left font-medium uppercase tracking-wider text-muted-foreground">
                      Agente
                    </TableHead>
                    <TableHead className="px-4 py-2 text-left font-medium uppercase tracking-wider text-muted-foreground">
                      Situação
                    </TableHead>
                    <TableHead className="px-4 py-2 text-left font-medium uppercase tracking-wider text-muted-foreground">
                      Quando
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {events.map((e) => (
                    <TableRow key={e.id} className="border-b border-border/20">
                      <TableCell className="px-4 py-2 font-mono text-foreground">
                        {e.event_type}
                      </TableCell>
                      <TableCell className="px-4 py-2 text-muted-foreground">
                        {e.entity_type}
                        {e.entity_id ? ` · ${e.entity_id.slice(0, 8)}` : ''}
                      </TableCell>
                      <TableCell className="px-4 py-2 text-foreground">
                        {e.routed_agent_id
                          ? (agentById.get(e.routed_agent_id) ?? 'Agente removido')
                          : '—'}
                      </TableCell>
                      <TableCell className="px-4 py-2">
                        <Badge
                          variant="outline"
                          className={cn('text-[9px]', STATUS_CLASS[e.routing_status])}
                        >
                          {STATUS_LABEL[e.routing_status] ?? e.routing_status}
                        </Badge>
                      </TableCell>
                      <TableCell className="px-4 py-2 text-muted-foreground">
                        {new Date(e.received_at).toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
