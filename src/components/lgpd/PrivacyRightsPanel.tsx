import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Download, Eraser, Loader2, ShieldQuestion, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import {
  anonymizeMyData,
  deleteMyData,
  exportMyData,
  listDeletionRequests,
  requestDeletion,
} from '@/services/lgpdService';

const SCOPES = ['all', 'memories', 'sessions', 'traces', 'evaluations'] as const;
type Scope = (typeof SCOPES)[number];

const SCOPE_LABELS: Record<Scope, string> = {
  all: 'Tudo',
  memories: 'Memorias',
  sessions: 'Sessoes',
  traces: 'Rastros',
  evaluations: 'Avaliacoes',
};

function formatDate(value?: string | null) {
  if (!value) return '-';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString('pt-BR');
}

function downloadJson(payload: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function PrivacyRightsPanel() {
  const queryClient = useQueryClient();
  const [scope, setScope] = useState<Scope>('all');
  const [reason, setReason] = useState('');

  const requests = useQuery({
    queryKey: ['lgpd_deletion_requests'],
    queryFn: () => listDeletionRequests(),
  });

  const exportData = useMutation({
    mutationFn: () => exportMyData(),
    onSuccess: (payload) => {
      downloadJson(payload, `meus-dados-${new Date().toISOString().slice(0, 10)}.json`);
      const total = Object.values(payload.counts ?? {}).reduce(
        (acc: number, n) => acc + (n ?? 0),
        0,
      );
      if (payload.truncated?.length) {
        toast.warning(`Exportacao incompleta (limite de linhas): ${payload.truncated.join(', ')}`);
      } else {
        toast.success(`Exportacao pronta: ${total} registro(s).`);
      }
    },
    onError: (error: Error) => toast.error(error.message || 'Nao foi possivel exportar seus dados'),
  });

  const requestErasure = useMutation({
    mutationFn: () => requestDeletion(scope, reason || undefined),
    onSuccess: () => {
      toast.success('Solicitacao registrada. O prazo legal de resposta e de 15 dias.');
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['lgpd_deletion_requests'] });
    },
    onError: (error: Error) =>
      toast.error(error.message || 'Nao foi possivel registrar a solicitacao'),
  });

  const deleteNow = useMutation({
    mutationFn: () => deleteMyData(scope, reason || undefined),
    onSuccess: (result) => {
      if (result.failed?.length) {
        toast.warning(`Exclusao incompleta. Falhou em: ${result.failed.join(', ')}`);
      } else {
        toast.success(`Exclusao executada: ${result.items_deleted} registro(s) apagado(s).`);
      }
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['lgpd_deletion_requests'] });
    },
    onError: (error: Error) => toast.error(error.message || 'Nao foi possivel excluir seus dados'),
  });

  const anonymize = useMutation({
    mutationFn: () => anonymizeMyData(reason || undefined),
    onSuccess: (result) => {
      if (result.failed?.length) {
        toast.warning(`Anonimizacao incompleta. Falhou em: ${result.failed.join(', ')}`);
      } else {
        toast.success(`Dados anonimizados. Referencia: ${result.ref}`);
      }
      void queryClient.invalidateQueries({ queryKey: ['lgpd_deletion_requests'] });
    },
    onError: (error: Error) =>
      toast.error(error.message || 'Nao foi possivel anonimizar seus dados'),
  });

  const busy =
    exportData.isPending || requestErasure.isPending || deleteNow.isPending || anonymize.isPending;

  return (
    <div className="space-y-3">
      <div className="nexus-card space-y-1">
        <h3 className="text-body-sm font-semibold text-foreground">
          Seus direitos como titular
        </h3>
        <p className="text-meta text-muted-foreground">
          Art. 18 da LGPD: acesso, portabilidade, eliminacao e anonimizacao dos seus dados.
          Anonimizar remove o vinculo com voce e nao pode ser desfeito.
        </p>
      </div>

      <div className="nexus-card space-y-3">
        <div className="space-y-1">
          <label htmlFor="privacy-scope" className="text-meta font-medium text-foreground">
            Abrangencia
          </label>
          <select
            id="privacy-scope"
            value={scope}
            onChange={(event) => setScope(event.target.value as Scope)}
            className="w-full rounded-md border border-border/40 bg-background px-3 py-2 text-meta text-foreground"
          >
            {SCOPES.map((option) => (
              <option key={option} value={option}>
                {SCOPE_LABELS[option]}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="privacy-reason" className="text-meta font-medium text-foreground">
            Motivo (opcional)
          </label>
          <Input
            id="privacy-reason"
            value={reason}
            maxLength={500}
            placeholder="Ex.: encerramento da conta"
            onChange={(event) => setReason(event.target.value)}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            className="gap-1"
            disabled={busy}
            onClick={() => exportData.mutate()}
          >
            {exportData.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Baixar meus dados
          </Button>

          <Button
            size="sm"
            variant="outline"
            className="gap-1"
            disabled={busy}
            onClick={() => requestErasure.mutate()}
          >
            {requestErasure.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldQuestion className="h-3.5 w-3.5" />
            )}
            Solicitar exclusao
          </Button>

          <Button
            size="sm"
            variant="outline"
            className="gap-1"
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  'Anonimizar troca o texto das suas memorias e os dados das suas sessoes por um codigo, sem volta. Conversas, anexos e rastros nao entram. Confirma?',
                )
              ) {
                anonymize.mutate();
              }
            }}
          >
            {anonymize.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Eraser className="h-3.5 w-3.5" />
            )}
            Anonimizar
          </Button>

          <Button
            size="sm"
            variant="destructive"
            className="gap-1"
            disabled={busy}
            onClick={() => {
              const alvo = SCOPE_LABELS[scope];
              if (
                window.confirm(
                  `Excluir ${alvo} agora apaga os registros de verdade, sem volta. Confirma?`,
                )
              ) {
                deleteNow.mutate();
              }
            }}
          >
            {deleteNow.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
            Excluir agora
          </Button>
        </div>
      </div>

      <div className="nexus-card space-y-2">
        <h3 className="text-body-sm font-semibold text-foreground">Exclusoes solicitadas</h3>
        {requests.isLoading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : requests.error ? (
          <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
            <AlertCircle className="h-4 w-4 text-destructive" />
            <p className="text-meta text-destructive">
              Nao foi possivel carregar suas solicitacoes.
            </p>
          </div>
        ) : (requests.data ?? []).length === 0 ? (
          <p className="text-meta text-muted-foreground/60">
            Nenhuma solicitacao registrada.
          </p>
        ) : (
          <div className="space-y-2">
            {(requests.data ?? []).map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center gap-3 rounded-lg border border-border/30 bg-secondary/30 p-3"
              >
                <div className="flex-1 min-w-[200px]">
                  <p className="text-meta font-medium text-foreground">
                    {item.scope ? SCOPE_LABELS[item.scope as Scope] ?? item.scope : 'Tudo'}
                  </p>
                  <p className="text-meta text-muted-foreground/60">
                    Solicitado em {formatDate(item.requested_at)}
                    {item.reason ? ` - ${item.reason}` : ''}
                  </p>
                </div>
                <Badge variant="outline" className="border-border/40 text-muted-foreground">
                  {item.status}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
