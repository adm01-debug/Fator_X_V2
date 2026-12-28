/** Edita os dados de cadastro de uma credencial (nunca o segredo) e mostra o histórico de uso dela. */
import { useEffect, useState } from 'react';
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
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import {
  getAuditLogs,
  updateCredential,
  type CredentialAuditLog,
  type CredentialEntry,
} from '@/services/credentialVaultService';
import { toast } from 'sonner';

const ACAO: Record<CredentialAuditLog['action'], string> = {
  created: 'Criada',
  accessed: 'Usada',
  updated: 'Editada',
  rotated: 'Rotacionada',
  revoked: 'Revogada',
  deleted: 'Excluída',
};

const QUEM: Record<CredentialAuditLog['actor_type'], string> = {
  user: 'pessoa',
  agent: 'agente',
  workflow: 'workflow',
  system: 'sistema',
};

const LIMITE = 50;

interface EditarCredencialDialogProps {
  /** `null` mantém o diálogo fechado. */
  credencial: Omit<CredentialEntry, 'encrypted_data'> | null;
  podeEditar: boolean;
  onClose: () => void;
  onSalvo: () => void;
}

export function EditarCredencialDialog({
  credencial,
  podeEditar,
  onClose,
  onSalvo,
}: EditarCredencialDialogProps) {
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [rotacao, setRotacao] = useState('');
  const [expira, setExpira] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!credencial) return;
    setNome(credencial.name);
    setDescricao(credencial.description ?? '');
    setRotacao(credencial.rotation_interval_days ? String(credencial.rotation_interval_days) : '');
    setExpira(credencial.expires_at?.slice(0, 10) ?? '');
  }, [credencial]);

  const historico = useQuery({
    queryKey: ['credencial-historico', credencial?.id],
    enabled: !!credencial,
    queryFn: () => getAuditLogs(credencial?.id ?? '', LIMITE),
  });

  const salvar = async () => {
    if (!credencial) return;
    const dias = rotacao.trim() ? Number(rotacao) : null;
    if (!nome.trim()) {
      toast.error('Informe um nome para a credencial');
      return;
    }
    if (dias !== null && (!Number.isInteger(dias) || dias <= 0)) {
      toast.error('A rotação deve ser um número de dias maior que zero');
      return;
    }
    const expiraAntes = credencial.expires_at?.slice(0, 10) ?? '';
    setSalvando(true);
    try {
      await updateCredential(credencial.id, {
        name: nome.trim(),
        description: descricao.trim(),
        // O serviço recalcula a próxima rotação: só vai quando o intervalo muda.
        ...(dias !== null && dias !== credencial.rotation_interval_days
          ? { rotation_interval_days: dias }
          : {}),
        ...(expira && expira !== expiraAntes ? { expires_at: new Date(expira).toISOString() } : {}),
      });
      toast.success('Credencial atualizada', { description: nome.trim() });
      onClose();
      onSalvo();
    } catch (e) {
      toast.error('Falha ao atualizar a credencial', {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={!!credencial} onOpenChange={(aberto) => !aberto && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{credencial?.name}</DialogTitle>
          <DialogDescription>
            O segredo não aparece aqui. Para trocá-lo, use "Rotacionar".
          </DialogDescription>
        </DialogHeader>
        {podeEditar && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="ec-nome">Nome</Label>
              <Input id="ec-nome" value={nome} onChange={(e) => setNome(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ec-descricao">Descrição</Label>
              <Input
                id="ec-descricao"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ec-rotacao">Rotação (dias)</Label>
              <Input
                id="ec-rotacao"
                inputMode="numeric"
                value={rotacao}
                onChange={(e) => setRotacao(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ec-expira">Expira em</Label>
              <Input
                id="ec-expira"
                type="date"
                value={expira}
                onChange={(e) => setExpira(e.target.value)}
              />
            </div>
          </div>
        )}
        <div className="space-y-2">
          <p className="text-body-sm font-medium">Histórico de uso (até {LIMITE} mais recentes)</p>
          {historico.isLoading && (
            <p className="text-meta text-muted-foreground">Carregando histórico…</p>
          )}
          {historico.isError && (
            <QueryErrorState
              variant="inline"
              error={historico.error}
              onRetry={() => void historico.refetch()}
            />
          )}
          {historico.data?.length === 0 && (
            <p className="text-meta text-muted-foreground">Nenhum uso registrado.</p>
          )}
          <ul className="max-h-56 space-y-1 overflow-y-auto text-meta">
            {historico.data?.map((h) => (
              <li key={h.id} className="flex justify-between gap-2">
                <span>
                  {ACAO[h.action]} por {QUEM[h.actor_type]}
                </span>
                <span className="text-muted-foreground">
                  {new Date(h.created_at).toLocaleString('pt-BR')}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Fechar
          </Button>
          {podeEditar && (
            <Button onClick={() => void salvar()} disabled={salvando}>
              Salvar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
