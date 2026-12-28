/** Cria um webhook a partir de um modelo, já apontado para o agente ou workflow que vai atendê-lo. */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { listAgentsForSelect } from '@/services/evaluationsService';
import { listWorkflowSummaries } from '@/services/workflowsService';
import { createWebhook, WEBHOOK_TEMPLATES } from '@/services/webhookTriggerService';
import { toast } from 'sonner';

type Alvo = 'agent' | 'workflow';

interface NovoWebhookDialogProps {
  /** Chave de `WEBHOOK_TEMPLATES`; `null` mantém o diálogo fechado. */
  modelo: string | null;
  onClose: () => void;
  onCriado: () => void;
}

export function NovoWebhookDialog({ modelo, onClose, onCriado }: NovoWebhookDialogProps) {
  const template = modelo ? WEBHOOK_TEMPLATES[modelo] : undefined;
  const [nome, setNome] = useState<string | null>(null);
  const [tipo, setTipo] = useState<Alvo>('agent');
  const [alvoId, setAlvoId] = useState('');
  const [instrucao, setInstrucao] = useState('');
  const [salvando, setSalvando] = useState(false);

  const alvos = useQuery({
    queryKey: ['webhook-alvos', tipo],
    enabled: !!template,
    queryFn: async () =>
      tipo === 'agent'
        ? (await listAgentsForSelect()).map((a) => ({ id: a.id, name: a.name }))
        : (await listWorkflowSummaries(200)).data.map((w) => ({ id: w.id, name: w.name })),
  });

  const fechar = () => {
    setNome(null);
    setAlvoId('');
    setInstrucao('');
    onClose();
  };

  const nomeFinal = (nome ?? template?.name ?? '').trim();

  const criar = async () => {
    if (!template || !nomeFinal || !alvoId) return;
    setSalvando(true);
    try {
      await createWebhook({
        ...template,
        name: nomeFinal,
        // O receptor recusa chamada sem credencial: modelo sem autenticação nasce com chave.
        auth_type: template.auth_type === 'none' ? 'api_key' : template.auth_type,
        target_type: tipo,
        target_id: alvoId,
        target_config: instrucao.trim() ? { prompt: instrucao.trim() } : {},
      });
      toast.success('Webhook criado', {
        description: 'Use "Gerar segredo" para obter a chave que o sistema de origem precisa.',
      });
      fechar();
      onCriado();
    } catch (e) {
      toast.error('Não foi possível criar o webhook', {
        description: e instanceof Error ? e.message : 'Erro desconhecido',
      });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={!!template} onOpenChange={(aberto) => !aberto && fechar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Novo webhook</DialogTitle>
          <DialogDescription>{template?.description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="wh-nome">Nome</Label>
            <Input
              id="wh-nome"
              value={nome ?? template?.name ?? ''}
              onChange={(e) => setNome(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="wh-tipo">Quem atende</Label>
            <Select
              value={tipo}
              onValueChange={(v) => {
                setTipo(v as Alvo);
                setAlvoId('');
              }}
            >
              <SelectTrigger id="wh-tipo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="agent">Agente</SelectItem>
                <SelectItem value="workflow">Workflow</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {alvos.isError ? (
            <QueryErrorState
              variant="inline"
              error={alvos.error}
              onRetry={() => void alvos.refetch()}
            />
          ) : (
            <div className="space-y-1">
              <Label htmlFor="wh-alvo">{tipo === 'agent' ? 'Agente' : 'Workflow'}</Label>
              <Select value={alvoId} onValueChange={setAlvoId} disabled={alvos.isLoading}>
                <SelectTrigger id="wh-alvo">
                  <SelectValue placeholder={alvos.isLoading ? 'Carregando…' : 'Escolha'} />
                </SelectTrigger>
                <SelectContent>
                  {(alvos.data ?? []).map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {alvos.data?.length === 0 && (
                <p className="text-meta text-muted-foreground">
                  Nenhum {tipo === 'agent' ? 'agente' : 'workflow'} neste workspace ainda.
                </p>
              )}
            </div>
          )}
          {tipo === 'agent' && (
            <div className="space-y-1">
              <Label htmlFor="wh-instrucao">O que o agente deve fazer com o evento (opcional)</Label>
              <Textarea
                id="wh-instrucao"
                rows={3}
                value={instrucao}
                onChange={(e) => setInstrucao(e.target.value)}
              />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={fechar}>
            Cancelar
          </Button>
          <Button onClick={() => void criar()} disabled={salvando || !nomeFinal || !alvoId}>
            Criar webhook
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
