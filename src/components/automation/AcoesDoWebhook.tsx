/** Gerar novo segredo e revogar um webhook. O segredo aparece uma única vez, para configurar quem envia. */
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { buildEdgeUrl } from '@/lib/edgeUrl';
import {
  regenerateSecret,
  revokeWebhook,
  type WebhookEndpoint,
} from '@/services/webhookTriggerService';
import { toast } from 'sonner';

const COMO_ENVIAR: Record<string, string> = {
  hmac_sha256: 'Quem envia assina o corpo com esta chave (HMAC SHA-256).',
  bearer: 'Quem envia manda esta chave no cabeçalho Authorization, depois de "Bearer".',
  api_key: 'Quem envia manda esta chave no cabeçalho x-api-key.',
};

interface AcoesDoWebhookProps {
  webhook: WebhookEndpoint;
  onMudou: () => void;
}

export function AcoesDoWebhook({ webhook, onMudou }: AcoesDoWebhookProps) {
  const [segredo, setSegredo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const executar = async (acao: () => Promise<void>, falhou: string) => {
    setOcupado(true);
    try {
      await acao();
    } catch (e) {
      toast.error(falhou, { description: e instanceof Error ? e.message : 'Erro desconhecido' });
    } finally {
      setOcupado(false);
    }
  };

  if (webhook.status === 'revoked') return null;

  return (
    <>
      <ConfirmDialog
        trigger={
          <Button size="sm" variant="outline" disabled={ocupado}>
            Gerar segredo
          </Button>
        }
        title={`Gerar um novo segredo para “${webhook.name}”?`}
        description="O segredo atual para de valer na hora. Quem envia eventos precisa ser atualizado com o novo."
        confirmLabel="Gerar segredo"
        onConfirm={() =>
          void executar(
            async () => setSegredo((await regenerateSecret(webhook.id)).secret),
            'Não foi possível gerar o segredo',
          )
        }
      />
      <ConfirmDialog
        trigger={
          <Button size="sm" variant="outline" disabled={ocupado}>
            Revogar
          </Button>
        }
        title={`Revogar o webhook “${webhook.name}”?`}
        description="Ele deixa de receber eventos. O histórico continua guardado."
        confirmLabel="Revogar"
        onConfirm={() =>
          void executar(async () => {
            await revokeWebhook(webhook.id);
            toast.success('Webhook revogado', { description: webhook.name });
            onMudou();
          }, 'Não foi possível revogar o webhook')
        }
      />
      <Dialog open={segredo !== null} onOpenChange={(aberto) => !aberto && setSegredo(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Novo segredo de “{webhook.name}”</DialogTitle>
            <DialogDescription>
              Anote agora: ao fechar esta janela, ele não aparece de novo.{' '}
              {COMO_ENVIAR[webhook.auth_type]}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor={`wh-url-${webhook.id}`}>Endereço</Label>
              <Input
                id={`wh-url-${webhook.id}`}
                readOnly
                className="font-mono text-meta"
                value={`${buildEdgeUrl('webhook-receiver')}?path=${encodeURIComponent(webhook.path)}`}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`wh-segredo-${webhook.id}`}>Segredo</Label>
              <Input
                id={`wh-segredo-${webhook.id}`}
                readOnly
                className="font-mono text-meta"
                value={segredo ?? ''}
              />
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
