/** Registra uma conexão: qual conector, com que nome e com qual credencial do cofre. */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import {
  connectService,
  registrarConectorDoCatalogo,
  type ConnectorDefinition,
} from '@/services/connectorRegistryService';
import { listCredentials } from '@/services/credentialVaultService';
import { toast } from 'sonner';

interface ConectarServicoDialogProps {
  /** `null` mantém o diálogo fechado. */
  conector: ConnectorDefinition | null;
  onClose: () => void;
  onConectado: () => void;
}

export function ConectarServicoDialog({
  conector,
  onClose,
  onConectado,
}: ConectarServicoDialogProps) {
  const [nome, setNome] = useState<string | null>(null);
  const [credencialId, setCredencialId] = useState('');
  const [salvando, setSalvando] = useState(false);
  const exigeCredencial = !!conector && conector.auth_type !== 'none';

  const credenciais = useQuery({
    queryKey: ['credenciais-ativas'],
    enabled: exigeCredencial,
    queryFn: () => listCredentials({ status: 'active' }),
  });

  const nomeFinal = (nome ?? conector?.name ?? '').trim();

  const fechar = () => {
    setNome(null);
    setCredencialId('');
    onClose();
  };

  const conectar = async () => {
    if (!conector || !nomeFinal || (exigeCredencial && !credencialId)) return;
    setSalvando(true);
    try {
      const cadastrado = conector.id ? conector : await registrarConectorDoCatalogo(conector.slug);
      await connectService(cadastrado.id, nomeFinal, credencialId || undefined);
      toast.success('Conexão registrada', { description: nomeFinal });
      fechar();
      onConectado();
    } catch (e) {
      toast.error('Não foi possível registrar a conexão', {
        description: e instanceof Error ? e.message : 'Erro desconhecido',
      });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={!!conector} onOpenChange={(aberto) => !aberto && fechar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Conectar {conector?.name}</DialogTitle>
          <DialogDescription>
            A conexão guarda qual credencial usar. Para saber se o serviço responde, use "Verificar
            saúde" depois.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="con-nome">Nome da conexão</Label>
            <Input
              id="con-nome"
              value={nome ?? conector?.name ?? ''}
              onChange={(e) => setNome(e.target.value)}
            />
          </div>
          {exigeCredencial &&
            (credenciais.isError ? (
              <QueryErrorState
                variant="inline"
                error={credenciais.error}
                onRetry={() => void credenciais.refetch()}
              />
            ) : (
              <div className="space-y-1">
                <Label htmlFor="con-credencial">Credencial do cofre</Label>
                <Select value={credencialId} onValueChange={setCredencialId}>
                  <SelectTrigger id="con-credencial">
                    <SelectValue placeholder="Escolha" />
                  </SelectTrigger>
                  <SelectContent>
                    {(credenciais.data ?? []).map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name} ({c.service_name})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {credenciais.data?.length === 0 && (
                  <p className="text-meta text-muted-foreground">
                    Nenhuma credencial ativa. Cadastre uma na aba Credenciais primeiro.
                  </p>
                )}
              </div>
            ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={fechar}>
            Cancelar
          </Button>
          <Button
            onClick={() => void conectar()}
            disabled={salvando || !nomeFinal || (exigeCredencial && !credencialId)}
          >
            Conectar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
