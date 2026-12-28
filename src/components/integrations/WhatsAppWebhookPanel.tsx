/**
 * WhatsAppWebhookPanel — Nexus Agents Studio (next-frontier sprint #2)
 *
 * Manages WhatsApp inbound webhook routing and shows recent received
 * events. Mirrors the Bitrix24WebhookPanel UX so operators have the
 * same mental model for both integrations.
 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  MessageCircle,
  Copy,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import { toast } from 'sonner';
import {
  WHATSAPP_EVENT_TYPES,
  WHATSAPP_PROVIDERS,
  type WhatsAppEventType,
  listWhatsAppRoutes,
  upsertWhatsAppRoute,
  deleteWhatsAppRoute,
  toggleWhatsAppRoute,
  listRecentWhatsAppEvents,
  getWhatsAppWebhookUrl,
} from '@/services/whatsappWebhookService';
import { listAgents } from '@/lib/agentService';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { formatDateTimeCompact } from '@/lib/format';

export function WhatsAppWebhookPanel() {
  const queryClient = useQueryClient();
  const [selectedEvent, setSelectedEvent] = useState<WhatsAppEventType | ''>('');
  const [selectedAgent, setSelectedAgent] = useState<string>('');
  const [adding, setAdding] = useState(false);

  const {
    data: routes = [],
    isLoading: loadingRoutes,
    error,
    refetch,
  } = useQuery({
    queryKey: ['whatsapp_routes'],
    queryFn: listWhatsAppRoutes,
  });
  const erroConsulta = error;
  const recarregar = refetch;

  const { data: agents = [] } = useQuery({
    queryKey: ['agents_for_routing_wa'],
    queryFn: () => listAgents(),
  });

  const { data: events = [], isLoading: loadingEvents } = useQuery({
    queryKey: ['whatsapp_webhook_events'],
    queryFn: () => listRecentWhatsAppEvents(20),
    refetchInterval: 30_000,
  });

  const webhookUrl = getWhatsAppWebhookUrl();

  const handleCopyUrl = () => {
    navigator.clipboard.writeText(webhookUrl);
    toast.success('URL copiada');
  };

  const handleAddRoute = async () => {
    if (!selectedEvent || !selectedAgent) {
      toast.error('Escolha um evento e um agente');
      return;
    }
    setAdding(true);
    try {
      await upsertWhatsAppRoute(selectedEvent as WhatsAppEventType, selectedAgent);
      toast.success('Rota criada');
      setSelectedEvent('');
      setSelectedAgent('');
      queryClient.invalidateQueries({ queryKey: ['whatsapp_routes'] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro');
    } finally {
      setAdding(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteWhatsAppRoute(id);
      toast.success('Rota removida');
      queryClient.invalidateQueries({ queryKey: ['whatsapp_routes'] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro');
    }
  };

  const handleToggle = async (id: string, current: boolean) => {
    try {
      await toggleWhatsAppRoute(id, !current);
      queryClient.invalidateQueries({ queryKey: ['whatsapp_routes'] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro');
    }
  };

  const usedEventTypes = new Set(routes.map((r) => r.event_type));
  const availableEvents = WHATSAPP_EVENT_TYPES.filter((e) => !usedEventTypes.has(e.id));

  const STATUS_CONFIG: Record<string, { label: string; color: string; icon: typeof CheckCircle2 }> =
    {
      routed: {
        label: 'Roteado',
        color: 'text-nexus-emerald border-nexus-emerald/50',
        icon: CheckCircle2,
      },
      no_route: {
        label: 'Sem rota',
        color: 'text-muted-foreground border-border/50',
        icon: AlertCircle,
      },
      failed: { label: 'Falhou', color: 'text-destructive border-destructive/50', icon: XCircle },
      invalid_signature: {
        label: 'Assinatura inválida',
        color: 'text-destructive border-destructive/50',
        icon: XCircle,
      },
      duplicate: {
        label: 'Duplicado',
        color: 'text-muted-foreground border-border/50',
        icon: AlertCircle,
      },
      pending: {
        label: 'Pendente',
        color: 'text-nexus-amber border-nexus-amber/50',
        icon: Loader2,
      },
    };

  return (
    <div className="space-y-4">
      {erroConsulta && <QueryErrorState error={erroConsulta} onRetry={recarregar} />}
      {/* Header */}
      <div className="flex items-center gap-2">
        <MessageCircle className="h-4 w-4 text-primary" />
        <h3 className="text-body-sm font-heading font-semibold text-foreground">
          Webhooks WhatsApp
        </h3>
        <Badge variant="outline" className="text-meta">
          {routes.length} rota{routes.length === 1 ? '' : 's'}
        </Badge>
      </div>

      {/* Webhook URL */}
      <div className="p-5">
        <h4 className="text-meta uppercase tracking-wider text-muted-foreground mb-2">
          URL do webhook (cole no provedor)
        </h4>
        <div className="flex items-center gap-2">
          <code
            className="flex-1 text-meta font-mono bg-secondary/40 px-3 py-2 rounded truncate"
            title={webhookUrl}
          >
            {webhookUrl}
          </code>
          <Button
            variant="outline"
            size="sm"
            onClick={handleCopyUrl}
            className="h-8 gap-1.5 text-meta shrink-0"
          >
            <Copy className="h-3 w-3" /> Copiar
          </Button>
        </div>
        <p className="text-meta text-muted-foreground mt-2">
          Cole esta URL no painel do seu provedor WhatsApp. Suportamos auto-detecção de:{' '}
          {WHATSAPP_PROVIDERS.map((p) => p.label).join(', ')}. Configure o token correspondente como
          variável de ambiente no Supabase (ex:{' '}
          <code className="bg-secondary/40 px-1">WHATSAPP_META_APP_SECRET</code>), e adicione seu
          número WhatsApp em{' '}
          <code className="bg-secondary/40 px-1">workspace_secrets.whatsapp_phone_number</code>.
        </p>
      </div>

      {/* Add new route */}
      {availableEvents.length > 0 && (
        <div className="p-5">
          <h4 className="text-meta uppercase tracking-wider text-muted-foreground mb-3">
            Adicionar rota
          </h4>
          <div className="flex flex-col sm:flex-row gap-2">
            <Select
              value={selectedEvent}
              onValueChange={(v) => setSelectedEvent(v as WhatsAppEventType)}
            >
              <SelectTrigger className="h-9 text-meta flex-1" aria-label="Tipo de evento">
                <SelectValue placeholder="Tipo de evento" />
              </SelectTrigger>
              <SelectContent>
                {availableEvents.map((e) => (
                  <SelectItem key={e.id} value={e.id} className="text-meta">
                    <div className="flex flex-col">
                      <span>{e.label}</span>
                      <span className="text-meta text-muted-foreground">{e.description}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={selectedAgent} onValueChange={setSelectedAgent}>
              <SelectTrigger className="h-9 text-meta flex-1" aria-label="Agente">
                <SelectValue placeholder="Agente" />
              </SelectTrigger>
              <SelectContent>
                {agents.length === 0 ? (
                  <SelectItem value="__none__" disabled className="text-meta">
                    Nenhum agente disponível
                  </SelectItem>
                ) : (
                  agents.map((a) => (
                    <SelectItem key={a.id} value={a.id} className="text-meta">
                      {a.name}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>

            <Button
              onClick={handleAddRoute}
              disabled={adding || !selectedEvent || !selectedAgent}
              className="gap-1.5 h-9 text-meta"
            >
              {adding ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
              Adicionar
            </Button>
          </div>
        </div>
      )}

      {/* Active routes */}
      <div className="overflow-hidden p-0">
        <div className="px-4 py-2 border-b border-border/40 bg-secondary/30">
          <h4 className="text-meta uppercase tracking-wider text-muted-foreground">Rotas ativas</h4>
        </div>
        {loadingRoutes ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : routes.length === 0 ? (
          <div className="py-8 text-center text-meta text-muted-foreground">
            Nenhuma rota configurada — adicione uma acima para começar a receber mensagens.
          </div>
        ) : (
          <Table className="w-full text-meta">
            <TableHeader className="border-b border-border/30">
              <TableRow>
                <TableHead className="text-left px-3 py-2 font-medium text-meta uppercase tracking-wider text-muted-foreground">
                  Evento
                </TableHead>
                <TableHead className="text-left px-3 py-2 font-medium text-meta uppercase tracking-wider text-muted-foreground">
                  Agente
                </TableHead>
                <TableHead className="text-center px-3 py-2 font-medium text-meta uppercase tracking-wider text-muted-foreground">
                  Ativo
                </TableHead>
                <TableHead className="px-3 py-2 w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {routes.map((r) => {
                const eventCfg = WHATSAPP_EVENT_TYPES.find((e) => e.id === r.event_type);
                const agent = agents.find((a) => a.id === r.agent_id);
                return (
                  <TableRow key={r.id} className="border-b border-border/20 hover:bg-secondary/20">
                    <TableCell className="px-3 py-2">
                      <div className="flex flex-col">
                        <code className="text-meta font-mono text-foreground">{r.event_type}</code>
                        <span className="text-meta text-muted-foreground">
                          {eventCfg?.label ?? '—'}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-2 text-foreground">
                      {agent?.name ?? (
                        <span className="text-muted-foreground italic">deletado</span>
                      )}
                    </TableCell>
                    <TableCell className="px-3 py-2 text-center">
                      <Switch
                        checked={r.is_enabled}
                        onCheckedChange={() => handleToggle(r.id, r.is_enabled)}
                      />
                    </TableCell>
                    <TableCell className="px-2 py-2">
                      <ConfirmDialog
                        trigger={
                          <Button variant="ghost" className="w-7 p-0">
                            <Trash2 className="h-3 w-3 text-destructive" />
                          </Button>
                        }
                        title={`Excluir a rota “${r.event_type}”?`}
                        description={`Os eventos do WhatsApp deixarão de ser entregues por essa rota.`}
                        confirmLabel="Excluir rota"
                        onConfirm={() => handleDelete(r.id)}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Recent events */}
      <div className="overflow-hidden p-0">
        <div className="px-4 py-2 border-b border-border/40 bg-secondary/30">
          <h4 className="text-meta uppercase tracking-wider text-muted-foreground">
            Mensagens recebidas ({events.length})
          </h4>
        </div>
        {loadingEvents ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : events.length === 0 ? (
          <div className="py-8 text-center text-meta text-muted-foreground">
            Nenhuma mensagem recebida ainda. Configure o webhook no provedor e envie uma mensagem
            teste.
          </div>
        ) : (
          <div className="max-h-[400px] overflow-y-auto">
            <Table className="w-full text-meta">
              <TableHeader className="border-b border-border/30 sticky top-0 bg-card">
                <TableRow>
                  <TableHead className="text-left px-3 py-2 font-medium text-meta uppercase tracking-wider text-muted-foreground">
                    Quando
                  </TableHead>
                  <TableHead className="text-left px-3 py-2 font-medium text-meta uppercase tracking-wider text-muted-foreground">
                    De
                  </TableHead>
                  <TableHead className="text-left px-3 py-2 font-medium text-meta uppercase tracking-wider text-muted-foreground">
                    Tipo
                  </TableHead>
                  <TableHead className="text-left px-3 py-2 font-medium text-meta uppercase tracking-wider text-muted-foreground">
                    Preview
                  </TableHead>
                  <TableHead className="text-left px-3 py-2 font-medium text-meta uppercase tracking-wider text-muted-foreground">
                    Status
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {events.map((e) => {
                  const cfg = STATUS_CONFIG[e.routing_status] ?? STATUS_CONFIG.pending;
                  const Icon = cfg.icon;
                  return (
                    <TableRow
                      key={e.id}
                      className="border-b border-border/20 hover:bg-secondary/20"
                    >
                      <TableCell className="px-3 py-2 text-meta text-muted-foreground whitespace-nowrap">
                        {formatDateTimeCompact(new Date(e.received_at))}
                      </TableCell>
                      <TableCell className="px-3 py-2 text-meta font-mono text-foreground whitespace-nowrap">
                        {e.from_phone ?? '—'}
                      </TableCell>
                      <TableCell className="px-3 py-2">
                        <code className="text-meta font-mono text-foreground">{e.event_type}</code>
                        <div className="text-[9px] text-muted-foreground">{e.provider}</div>
                      </TableCell>
                      <TableCell
                        className="px-3 py-2 text-meta text-foreground max-w-[200px] truncate"
                        title={e.body_preview ?? ''}
                      >
                        {e.body_preview ?? <span className="italic text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="px-3 py-2">
                        <Badge variant="outline" className={`text-[9px] gap-1 ${cfg.color}`}>
                          <Icon className="h-2.5 w-2.5" /> {cfg.label}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}

export default WhatsAppWebhookPanel;
