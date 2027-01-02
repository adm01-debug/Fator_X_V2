/**
 * Recuperação em dois estágios (vetor → reordenação por modelo), de ponta a ponta.
 *
 * `src/services/ragPipelineService.ts` implementa `searchAndRerank` desde a etapa do RAG v2,
 * mas nenhuma tela chamava a função: a busca real do produto (`/search`, aba Buscar do
 * Cérebro, `SearchPage`) faz só a busca híbrida da `semantic-search`. O estágio de rerank
 * ficava acessível apenas pelo `RagRerankTestDialog`, que recebe os trechos já prontos e
 * não faz a busca vetorial.
 *
 * Este painel fecha o circuito: digita a pergunta → embed + `match_documents` +
 * `rag-rerank-v2` numa chamada (`searchAndRerank`). Serve à mesma decisão de negócio da
 * aba Buscar: mostrar os trechos que sustentam a resposta, na ordem do reranker.
 */
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, Search, Layers } from 'lucide-react';
import { toast } from 'sonner';
import { searchAndRerank, EMBEDDING_DIM } from '@/services/ragPipelineService';

export interface TrechoReranked {
  id?: string;
  content?: string;
  score?: number;
  relevance_score?: number;
  [k: string]: unknown;
}

export function RagDoisEstagiosPanel({ knowledgeBaseId }: { knowledgeBaseId?: string }) {
  const [pergunta, setPergunta] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [trechos, setTrechos] = useState<TrechoReranked[]>([]);
  const [candidatos, setCandidatos] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const buscar = async () => {
    if (!pergunta.trim()) return;
    if (!knowledgeBaseId) {
      const mensagem = 'Escolha uma base de conhecimento específica para buscar em dois estágios.';
      setErro(mensagem);
      toast.error(mensagem);
      return;
    }
    setBuscando(true);
    setTrechos([]);
    setCandidatos(null);
    setErro(null);
    try {
      const resposta = (await searchAndRerank(pergunta.trim(), knowledgeBaseId, 5)) as {
        results?: TrechoReranked[];
        reranked?: TrechoReranked[];
        total_candidates?: number;
      };
      const lista = resposta?.results ?? resposta?.reranked ?? [];
      setTrechos(Array.isArray(lista) ? lista : []);
      setCandidatos(
        typeof resposta?.total_candidates === 'number' ? resposta.total_candidates : null,
      );
      if (!lista.length) toast.info('Nenhum trecho passou o limiar de similaridade.');
    } catch (e) {
      const mensagem = e instanceof Error ? e.message : 'Falha na busca em dois estágios';
      setErro(mensagem);
      toast.error(mensagem);
    } finally {
      setBuscando(false);
    }
  };

  return (
    <Card data-testid="rag-dois-estagios">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-body">
          <Layers className="h-4 w-4 text-primary" />
          Busca em dois estágios
        </CardTitle>
        <CardDescription>
          Vetor (top 50) e depois reordenação por modelo de linguagem. É a mesma pergunta, com o
          trecho escolhido pelo reranker em vez da similaridade bruta. Vetor de {EMBEDDING_DIM}{' '}
          dimensões.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex gap-2">
          <Input
            value={pergunta}
            onChange={(e) => setPergunta(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void buscar()}
            placeholder="O que você quer encontrar?"
            aria-label="Pergunta para busca em dois estágios"
          />
          <Button
            onClick={() => void buscar()}
            disabled={buscando || !pergunta.trim()}
            className="gap-1.5"
          >
            {buscando ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            Buscar
          </Button>
        </div>

        {candidatos !== null && (
          <p className="text-meta text-muted-foreground">
            {candidatos} candidato(s) do vetor → {trechos.length} exibido(s) pelo reranker.
          </p>
        )}

        {trechos.length > 0 && (
          <ol className="space-y-2">
            {trechos.map((t, i) => (
              <li key={String(t.id ?? i)} className="rounded-lg border p-3">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-meta">
                    #{i + 1}
                  </Badge>
                  {typeof (t.relevance_score ?? t.score) === 'number' && (
                    <span className="text-meta text-muted-foreground">
                      relevância {Number(t.relevance_score ?? t.score).toFixed(3)}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-body-sm whitespace-pre-wrap break-words">
                  {String(t.content ?? '(trecho sem conteúdo)')}
                </p>
              </li>
            ))}
          </ol>
        )}

        {erro && (
          <p role="alert" className="text-meta text-destructive">
            Falha na busca em dois estágios: {erro}
          </p>
        )}

        {!buscando && trechos.length === 0 && !erro && (
          <p className="text-meta text-muted-foreground">
            Sem resultado ainda. Selecione uma base com documentos ingeridos.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
