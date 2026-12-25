/**
 * Etapa 131 do `docs/qa/04-PLANO.md` (achado UI-MOCK-01).
 *
 * Este painel declarava `mockLogs` com 5 entradas inventadas, com timestamps de
 * `2024-05-11` e mensagens como "15 páginas extraídas, 4 tabelas detectadas" e
 * "Falha na conexão com Pinecone". Estava montado na coluna lateral da aba
 * principal da página de Conhecimento (`KnowledgePage.tsx:496`), ou seja: aparecia
 * para quem abrisse a página, sem clicar em nada. Um painel chamado "logs de
 * ingestão" com data de maio de 2024 parece histórico.
 *
 * Agora lê `document_ingestion_events` pelo service que já existe
 * (`listIngestionEvents`, `src/services/documentIngestionService.ts:334`) e assina
 * os eventos novos com `subscribeIngestionEvents` (`:345`) — então o badge "Live"
 * passou a ser verdade.
 *
 * Sem `ingestionId` por prop, o painel mostra a ingestão mais recente
 * (`listIngestions`, `:39`) e diz de qual arquivo são os eventos. O estágio fixo
 * ('Parsing' | 'Chunking' | …) do mock NÃO foi reproduzido: o dado real tem
 * `status` e `progress_pct`, e inventar estágio seria repetir o defeito.
 *
 * O rodapé "Pipeline Health — 99.8% Nominal" saiu: era outro número literal, de
 * uma métrica que não é medida em nenhum lugar.
 */
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Terminal,
  CheckCircle2,
  Circle,
  AlertCircle,
  Clock,
  ChevronRight,
  Loader2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  listIngestionEvents,
  listIngestions,
  subscribeIngestionEvents,
  type IngestionEvent,
  type IngestionStatus,
} from '@/services/documentIngestionService';

const CONCLUIDO: IngestionStatus[] = ['ready'];
const FALHOU: IngestionStatus[] = ['error', 'cancelled'];

function iconeDe(status: IngestionStatus) {
  if (CONCLUIDO.includes(status)) {
    return <CheckCircle2 className="h-4 w-4" className="h-4 w-4 text-nexus-emerald" />;
  }
  if (FALHOU.includes(status)) {
    return <AlertCircle className="h-4 w-4" className="h-4 w-4 text-destructive" />;
  }
  if (status === 'pending') {
    return <Circle className="h-4 w-4" className="h-4 w-4 text-muted-foreground" />;
  }
  return <Clock className="h-4 w-4" className="h-4 w-4 text-primary animate-pulse" />;
}

interface Props {
  /** Ingestão a inspecionar. Sem isto, o painel usa a ingestão mais recente. */
  ingestionId?: string | null;
  className?: string;
}

export function IngestionLogsPanel({ ingestionId = null, className }: Props) {
  const [eventoAberto, setEventoAberto] = useState<string | null>(null);
  const queryClient = useQueryClient();

  // Sem ingestão escolhida, o painel mostra a mais recente — e diz qual é.
  const recentes = useQuery({
    queryKey: ['document_ingestions', 'recentes'],
    queryFn: () => listIngestions(),
    enabled: !ingestionId,
  });
  const ingestao = ingestionId ? null : (recentes.data?.[0] ?? null);
  const idEmUso = ingestionId ?? ingestao?.id ?? null;

  const eventos = useQuery({
    queryKey: ['document_ingestion_events', idEmUso],
    queryFn: () => listIngestionEvents(idEmUso as string),
    enabled: Boolean(idEmUso),
  });

  useEffect(() => {
    if (!idEmUso) return;
    const cancelar = subscribeIngestionEvents(idEmUso, () => {
      queryClient.invalidateQueries({ queryKey: ['document_ingestion_events', idEmUso] });
    });
    return cancelar;
  }, [idEmUso, queryClient]);

  const carregando = recentes.isLoading || eventos.isLoading;
  const erro = recentes.error ?? eventos.error;
  const lista: IngestionEvent[] = eventos.data ?? [];
  const aoVivo = Boolean(idEmUso) && !erro;

  return (
    <Card className={cn('flex flex-col h-full bg-card/30 border-border/40 overflow-hidden', className)}>
      <div className="p-4 border-b border-border/40 bg-muted/20 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="h-4 w-4" className="h-4 w-4 text-primary shrink-0" />
          <div className="min-w-0">
            <h3 className="text-meta font-bold uppercase tracking-widest">Eventos de ingestão</h3>
            {ingestao ? (
              <p className="text-meta text-muted-foreground truncate">{ingestao.filename}</p>
            ) : null}
          </div>
        </div>
        {aoVivo ? (
          <Badge
            variant="outline"
            className="text-meta font-mono border-primary/20 text-primary shrink-0"
          >
            Ao vivo
          </Badge>
        ) : null}
      </div>

      <ScrollArea className="flex-1">
        {carregando ? (
          <div className="p-4 flex items-center gap-2 text-meta text-muted-foreground">
            <Loader2 className="h-4 w-4" className="h-3 w-3 animate-spin" /> Carregando eventos…
          </div>
        ) : null}

        {!carregando && erro ? (
          <div className="p-4 space-y-1">
            <p className="text-meta font-bold text-destructive">
              Não foi possível ler os eventos de ingestão.
            </p>
            <p className="text-meta text-muted-foreground font-mono">
              {erro instanceof Error ? erro.message : 'Erro desconhecido.'}
            </p>
          </div>
        ) : null}

        {!carregando && !erro && !idEmUso ? (
          <div className="p-4 space-y-1">
            <p className="text-meta font-bold">Nenhuma ingestão ainda.</p>
            <p className="text-meta text-muted-foreground">
              Envie um documento para a base de conhecimento e o processamento aparece aqui.
            </p>
          </div>
        ) : null}

        {!carregando && !erro && idEmUso && lista.length === 0 ? (
          <div className="p-4 space-y-1">
            <p className="text-meta font-bold">Nenhum evento para esta ingestão.</p>
            <p className="text-meta text-muted-foreground">
              O processamento não registrou nenhum passo — ou ainda não começou.
            </p>
          </div>
        ) : null}

        <div className="divide-y divide-border/20">
          {lista.map((evento) => {
            const aberto = eventoAberto === evento.id;
            const detalhe =
              evento.metadata && Object.keys(evento.metadata).length > 0
                ? JSON.stringify(evento.metadata, null, 2)
                : null;
            const conteudo = (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {iconeDe(evento.status)}
                    <div className="space-y-0.5">
                      <p className="text-meta font-bold uppercase tracking-tight text-foreground">
                        {evento.status} · {evento.progress_pct}%
                      </p>
                      <p className="text-meta text-muted-foreground font-mono">
                        {new Date(evento.created_at).toLocaleString('pt-BR')}
                      </p>
                    </div>
                  </div>
                  {detalhe ? (
                    <ChevronRight className="h-4 w-4"
                      className={cn(
                        'h-3 w-3 text-muted-foreground transition-transform',
                        aberto && 'rotate-90',
                      )}
                    />
                  ) : null}
                </div>

                {evento.message ? (
                  <p className="text-meta mt-2 text-foreground/80 leading-relaxed">
                    {evento.message}
                  </p>
                ) : null}

                {aberto && detalhe ? (
                  <div className="mt-3 p-2 rounded bg-background/50 border border-border/20">
                    <p className="text-meta text-muted-foreground font-mono whitespace-pre-wrap">
                      {detalhe}
                    </p>
                  </div>
                ) : null}
              </>
            );

            // Só vira elemento interativo quando há metadado para abrir — e aí é
            // um <button> de verdade, em vez de div com role: teclado e leitor de
            // tela funcionam sem remendo.
            return detalhe ? (
              <button
                key={evento.id}
                type="button"
                className={cn(
                  'w-full text-left p-4 transition-colors cursor-pointer hover:bg-primary/5',
                  aberto && 'bg-primary/5',
                )}
                aria-expanded={aberto}
                onClick={() => setEventoAberto(aberto ? null : evento.id)}
              >
                {conteudo}
              </button>
            ) : (
              <div key={evento.id} className="p-4">
                {conteudo}
              </div>
            );
          })}
        </div>
      </ScrollArea>
    </Card>
  );
}
