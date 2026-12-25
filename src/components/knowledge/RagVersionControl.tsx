import { useQuery } from '@tanstack/react-query';
import { History, Layers, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { RealtimeVectorCharts } from '@/components/knowledge/RealtimeVectorCharts';
import { getRagIndexVersions } from '@/services/knowledgeService';

/**
 * Versoes efetivas do pipeline RAG.
 *
 * Cada linha e uma combinacao provider/model/dimensoes usada por ao menos um
 * indice vetorial ativo. Trocar de modelo = novo indice, logo nova linha aqui.
 */
export function RagVersionControl({ className }: { className?: string }) {
  const {
    data: versions,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['rag_index_versions'],
    queryFn: getRagIndexVersions,
    refetchInterval: 60_000,
  });

  const rows = versions ?? [];

  return (
    <div className={'space-y-6 ' + (className ?? '')}>
      <Card className="p-5 bg-card/30 border-border/40 space-y-4">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4" className="h-4 w-4 text-primary" />
          <div>
            <h3 className="text-title-sm font-bold text-foreground">Versoes do pipeline</h3>
            <p className="text-meta text-muted-foreground">
              Combinacoes de provedor, modelo e dimensao em uso pelos indices vetoriais
            </p>
          </div>
        </div>

        {isError ? (
          <p className="text-meta text-destructive" role="status">
            Nao foi possivel ler as versoes do pipeline. Tente novamente em instantes.
          </p>
        ) : isLoading ? (
          <div className="h-20 flex items-center justify-center">
            <RefreshCw className="h-4 w-4" className="h-5 w-5 animate-spin text-muted-foreground/30" />
          </div>
        ) : rows.length === 0 ? (
          <p className="text-meta text-muted-foreground py-4">
            Nenhum indice vetorial configurado. Crie uma base de conhecimento para gerar a primeira
            versao do pipeline.
          </p>
        ) : (
          <ul className="space-y-2">
            {rows.map((v) => (
              <li
                key={v.key}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/40 bg-background/40 p-3"
              >
                <div className="min-w-0">
                  <p className="text-body-sm font-bold text-foreground truncate">
                    {v.provider} / {v.model}
                  </p>
                  <p className="text-meta text-muted-foreground">
                    {v.dimensions} dimensoes · {v.indexes} indice{v.indexes > 1 ? 's' : ''}
                    {v.knowledgeBases.length > 0 && ` · ${v.knowledgeBases.slice(0, 2).join(', ')}`}
                    {v.knowledgeBases.length > 2 && ` +${v.knowledgeBases.length - 2}`}
                  </p>
                </div>
                <Badge
                  variant={v.status === 'active' ? 'default' : 'secondary'}
                  className="shrink-0 gap-1"
                >
                  <Layers className="h-4 w-4" className="h-3 w-3" />
                  {v.status}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <RealtimeVectorCharts className="h-4 w-4" />
    </div>
  );
}
