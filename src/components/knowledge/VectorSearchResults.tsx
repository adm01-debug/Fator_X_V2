/**
 * Etapa 130 do `docs/qa/04-PLANO.md` (achado UI-MOCK-01).
 *
 * Este componente mostrava 3 resultados INVENTADOS (scores 0.982/0.854/0.721 e
 * arquivos que não existem), com os badges fixos "3 Matches Found" e
 * `Query: "Arquitetura Nexus"`, montado na aba "Busca" da página de Conhecimento.
 * Não fazia nenhuma chamada de dado.
 *
 * Agora chama a busca semântica que já existe e já está em uso:
 * `semanticSearch` (`src/services/searchService.ts:29`), a mesma que a `/search`
 * consome — um único service, uma única edge (`semantic-search`).
 *
 * Campos que a maquete tinha e o dado real não tem (`metadata.page`,
 * `metadata.tokens`) foram REMOVIDOS, não estimados: estimar é como este defeito
 * nasceu. No lugar do badge fixo "Verified Source" entra `matched_via`, que é
 * informação de verdade sobre como o trecho foi encontrado.
 */
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Search, FileText, Link as LinkIcon, AlertTriangle, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { semanticSearch, type SemanticSearchResult } from '@/services/searchService';

const COMO_ENCONTROU: Record<SemanticSearchResult['matched_via'], string> = {
  vector: 'Semelhança vetorial',
  trigram: 'Semelhança de texto',
  ilike: 'Trecho literal',
};

interface Props {
  /** Restringe a busca a uma base. Sem isto, busca em todas as bases do usuário. */
  knowledgeBaseId?: string | null;
}

export function VectorSearchResults({ knowledgeBaseId = null }: Props) {
  const [consulta, setConsulta] = useState('');
  const [consultaFeita, setConsultaFeita] = useState<string | null>(null);

  const busca = useMutation({
    mutationFn: (termo: string) => semanticSearch(termo, { knowledgeBaseId, topK: 10 }),
    onSuccess: (_dados, termo) => setConsultaFeita(termo),
  });

  const termo = consulta.trim();
  const resultados = busca.data?.results ?? [];

  function buscar() {
    if (!termo || busca.isPending) return;
    busca.mutate(termo);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Search className="h-4 w-4" className="h-5 w-5 text-primary" />
          <h3 className="text-title-sm font-bold">Busca semântica no conhecimento</h3>
        </div>
        {busca.isSuccess && consultaFeita ? (
          <div className="flex items-center gap-2">
            <Badge
              variant="secondary"
              className="bg-nexus-emerald/10 text-nexus-emerald border-nexus-emerald/20 font-bold"
            >
              {busca.data.total} {busca.data.total === 1 ? 'resultado' : 'resultados'}
            </Badge>
            <Badge variant="outline" className="text-meta font-mono">
              {`Consulta: "${consultaFeita}"`}
            </Badge>
            {busca.data.cached ? (
              <Badge variant="outline" className="text-meta">
                Em cache
              </Badge>
            ) : null}
          </div>
        ) : null}
      </div>

      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          buscar();
        }}
      >
        <Input
          value={consulta}
          onChange={(e) => setConsulta(e.target.value)}
          placeholder="O que você procura no conhecimento?"
          aria-label="Termo de busca semântica"
          className="max-w-md"
        />
        <Button type="submit" disabled={!termo || busca.isPending}>
          {busca.isPending ? <Loader2 className="h-4 w-4" className="h-4 w-4 animate-spin" /> : 'Buscar'}
        </Button>
      </form>

      {busca.isError ? (
        <Card className="flex items-start gap-3 p-5 bg-destructive/5 border-destructive/30">
          <AlertTriangle className="h-4 w-4" className="h-4 w-4 text-destructive" />
          <div>
            <p className="text-body-sm font-bold">A busca não respondeu.</p>
            <p className="text-meta text-muted-foreground">
              {busca.error instanceof Error ? busca.error.message : 'Erro desconhecido.'}
            </p>
            <Button variant="outline" className="mt-3" onClick={buscar} disabled={busca.isPending}>
              Tentar de novo
            </Button>
          </div>
        </Card>
      ) : null}

      {!busca.isPending && !busca.isError && consultaFeita && resultados.length === 0 ? (
        <Card className="p-5 bg-card/30 border-border/40">
          <p className="text-body-sm font-bold">Nenhum trecho encontrado.</p>
          <p className="text-meta text-muted-foreground">
            Nada no conhecimento indexado casou com essa consulta. Documento recém-enviado só
            aparece depois da ingestão.
          </p>
        </Card>
      ) : null}

      {!consultaFeita && !busca.isPending && !busca.isError ? (
        <Card className="p-5 bg-card/30 border-border/40">
          <p className="text-body-sm font-bold">Digite uma consulta para buscar.</p>
          <p className="text-meta text-muted-foreground">
            A busca compara o significado da sua pergunta com os trechos já indexados.
          </p>
        </Card>
      ) : null}

      {resultados.length > 0 ? (
        <ScrollArea className="h-[400px] pr-4">
          <div className="space-y-4">
            {resultados.map((resultado) => (
              <Card
                key={resultado.chunk_id}
                className="p-5 bg-card/30 border-border/40 group hover:border-primary/40 transition-all hover:shadow-nexus-xl hover:shadow-primary/5"
              >
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <div
                      className={cn(
                        'px-2 py-1 rounded text-meta font-bold uppercase tracking-tighter',
                        resultado.similarity > 0.9
                          ? 'bg-nexus-emerald/10 text-nexus-emerald border border-nexus-emerald/20'
                          : resultado.similarity > 0.8
                            ? 'bg-nexus-cyan/10 text-nexus-cyan border border-nexus-cyan/20'
                            : 'bg-muted text-muted-foreground border border-border/40',
                      )}
                    >
                      Score: {(resultado.similarity * 100).toFixed(1)}%
                    </div>
                    <div className="flex items-center gap-1.5 text-meta font-bold text-muted-foreground uppercase tracking-widest">
                      <FileText className="h-4 w-4" className="h-3 w-3" />
                      {resultado.document_title ?? 'Documento sem título'}
                    </div>
                  </div>
                  {resultado.source_url ? (
                    <a
                      href={resultado.source_url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="text-meta font-bold text-primary uppercase"
                    >
                      Abrir origem
                    </a>
                  ) : null}
                </div>

                <p className="text-body-sm text-foreground/90 leading-relaxed font-medium mb-4 italic border-l-2 border-primary/20 pl-4">
                  {`"${resultado.content}"`}
                </p>

                <div className="flex items-center gap-4 pt-4 border-t border-border/10">
                  <div className="flex items-center gap-1.5">
                    <LinkIcon className="h-4 w-4" className="h-3 w-3 text-primary/60" />
                    <span className="text-meta font-bold text-muted-foreground uppercase">
                      {COMO_ENCONTROU[resultado.matched_via]}
                    </span>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </ScrollArea>
      ) : null}
    </div>
  );
}
