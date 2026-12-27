/**
 * Gera o postmortem a partir de um incidente ou de um game day já registrado: o banco monta a linha
 * do tempo e o resumo. Existiu até julho/2026 e se perdeu num merge; o serviço ficou sem tela.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Activity, Loader2, ShieldAlert, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  generateFromGameday,
  generateFromIncident,
  listRecentGameDays,
  listRecentIncidentRuns,
} from '@/services/postmortemService';

type Origem = 'incidente' | 'gameday';

const quando = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';

function Fontes({ workspaceId, onGerado }: { workspaceId: string; onGerado: () => void }) {
  const navigate = useNavigate();

  const fontes = useQuery({
    queryKey: ['postmortems', 'fontes', workspaceId],
    queryFn: async () => {
      const [incidentes, gamedays] = await Promise.all([
        listRecentIncidentRuns(workspaceId),
        listRecentGameDays(workspaceId),
      ]);
      return { incidentes, gamedays };
    },
  });

  const gerar = useMutation({
    mutationFn: ({ origem, id }: { origem: Origem; id: string }) =>
      origem === 'incidente' ? generateFromIncident(id) : generateFromGameday(id),
    onSuccess: (id) => {
      toast.success('Postmortem gerado');
      onGerado();
      navigate(`/observability/postmortems/${id}`);
    },
    onError: (e: Error) => toast.error(`Não foi possível gerar: ${e.message}`),
  });

  const linha = (origem: Origem, id: string, titulo: string, etiqueta: string | null) => (
    <button
      key={id}
      type="button"
      disabled={gerar.isPending}
      onClick={() => gerar.mutate({ origem, id })}
      className="flex w-full items-center gap-2 rounded-md border border-border p-2.5 text-left text-body-sm transition-colors hover:bg-secondary/40 disabled:opacity-50"
    >
      <span className="flex-1 truncate">{titulo}</span>
      {etiqueta && <Badge variant="outline">{etiqueta}</Badge>}
    </button>
  );
  const vazio = (texto: string) => (
    <p className="py-6 text-center text-body-sm text-muted-foreground">{texto}</p>
  );

  return fontes.isError ? (
    <QueryErrorState
      error={fontes.error}
      onRetry={() => void fontes.refetch()}
      title="Não foi possível carregar incidentes e game days"
    />
  ) : fontes.isLoading ? (
    <div className="flex justify-center py-8">
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
    </div>
  ) : (
    <Tabs defaultValue="incidente">
      <TabsList>
        <TabsTrigger value="incidente">
          <ShieldAlert className="mr-2 h-4 w-4" /> Incidentes
        </TabsTrigger>
        <TabsTrigger value="gameday">
          <Activity className="mr-2 h-4 w-4" /> Game days
        </TabsTrigger>
      </TabsList>
      <TabsContent value="incidente" className="max-h-80 space-y-1.5 overflow-y-auto">
        {fontes.data?.incidentes.length
          ? fontes.data.incidentes.map((r) =>
              linha(
                'incidente',
                r.id,
                `${quando(r.started_at)} · ${r.triggered_by ?? 'origem não registrada'}`,
                r.status,
              ),
            )
          : vazio('Nenhum incidente recente.')}
      </TabsContent>
      <TabsContent value="gameday" className="max-h-80 space-y-1.5 overflow-y-auto">
        {fontes.data?.gamedays.length
          ? fontes.data.gamedays.map((g) =>
              linha('gameday', g.id, g.title ?? 'Sem título', g.scenario),
            )
          : vazio('Nenhum game day finalizado.')}
      </TabsContent>
    </Tabs>
  );
}

export function GerarPostmortemDialog({ workspaceId }: { workspaceId: string | null | undefined }) {
  const [aberto, setAberto] = useState(false);

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        <Button variant="outline" disabled={!workspaceId}>
          <Wand2 className="mr-2 h-4 w-4" /> Gerar de incidente
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Gerar postmortem</DialogTitle>
          <DialogDescription>
            Escolha a origem. O rascunho abre no editor já com a linha do tempo.
          </DialogDescription>
        </DialogHeader>
        {workspaceId && <Fontes workspaceId={workspaceId} onGerado={() => setAberto(false)} />}
      </DialogContent>
    </Dialog>
  );
}
