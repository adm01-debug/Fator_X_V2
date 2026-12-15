/**
 * AgentKnowledgePanel — o que o agente sabe e o que ele nunca faz.
 *
 * Fecha a lacuna deixada pela porta única (#528): havia o `agent-invoke` e o
 * cadastro do agente, mas nenhuma forma de dizer "este agente consulta esta
 * base" nem "estas regras valem acima do material". Sem esta tela, a base de
 * conhecimento existia no banco e o agente nunca a lia.
 *
 * O teste de contexto usa a MESMA função que a edge usa
 * (`agent_knowledge_context`), então o que aparece aqui é exatamente o que o
 * modelo recebe — não uma estimativa.
 */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Loader2, Plus, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Textarea } from '@/components/ui/textarea';
import {
  lerConhecimentoDoAgente,
  listarBasesDoWorkspace,
  salvarConhecimentoDoAgente,
  simularContexto,
} from '@/services/agentKnowledgeService';

interface AgentKnowledgePanelProps {
  agentId: string;
}

export function AgentKnowledgePanel({ agentId }: AgentKnowledgePanelProps) {
  const queryClient = useQueryClient();
  const [selecionadas, setSelecionadas] = useState<string[]>([]);
  const [regras, setRegras] = useState<string[]>([]);
  const [novaRegra, setNovaRegra] = useState('');
  const [consulta, setConsulta] = useState('');
  const [resultado, setResultado] = useState<{ bases_usadas: number; trechos: number; contexto: string } | null>(
    null,
  );

  const basesQuery = useQuery({
    queryKey: ['knowledge_bases', 'para-agente'],
    queryFn: listarBasesDoWorkspace,
    staleTime: 60_000,
  });

  const conhecimentoQuery = useQuery({
    queryKey: ['agents', agentId, 'conhecimento'],
    queryFn: () => lerConhecimentoDoAgente(agentId),
  });

  useEffect(() => {
    if (!conhecimentoQuery.data) return;
    setSelecionadas(conhecimentoQuery.data.knowledge_base_ids);
    setRegras(conhecimentoQuery.data.regras_fixas);
  }, [conhecimentoQuery.data]);

  const basesPorId = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const base of basesQuery.data ?? []) mapa.set(base.id, base.name);
    return mapa;
  }, [basesQuery.data]);

  const salvar = useMutation({
    mutationFn: () =>
      salvarConhecimentoDoAgente(agentId, {
        knowledge_base_ids: selecionadas,
        regras_fixas: regras,
      }),
    onSuccess: () => {
      toast.success('Conhecimento do agente atualizado');
      queryClient.invalidateQueries({ queryKey: ['agents', agentId, 'conhecimento'] });
    },
    onError: (erro: Error) => toast.error(`Não foi possível salvar: ${erro.message}`),
  });

  const testar = useMutation({
    mutationFn: () => simularContexto(agentId, consulta),
    onSuccess: (dados) => setResultado(dados),
    onError: (erro: Error) => toast.error(`Falha ao testar: ${erro.message}`),
  });

  const alternarBase = (id: string) => {
    setSelecionadas((atuais) =>
      atuais.includes(id) ? atuais.filter((b) => b !== id) : [...atuais, id],
    );
  };

  const adicionarRegra = () => {
    const limpa = novaRegra.trim();
    if (!limpa) return;
    setRegras((atuais) => [...atuais, limpa]);
    setNovaRegra('');
  };

  const carregando = basesQuery.isLoading || conhecimentoQuery.isLoading;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-body">
            <BookOpen className="h-4 w-4" /> Base de conhecimento
          </CardTitle>
          <CardDescription>
            O agente recebe até 6 trechos daqui a cada pergunta, escolhidos pela consulta do
            usuário. Base sem documento não acrescenta nada.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {basesQuery.isError ? (
            <QueryErrorState
              error={basesQuery.error}
              onRetry={() => void basesQuery.refetch()}
              title="Não foi possível carregar as bases de conhecimento"
            />
          ) : carregando ? (
            <div className="flex items-center gap-2 text-body-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando bases...
            </div>
          ) : (basesQuery.data ?? []).length === 0 ? (
            <p className="text-body-sm text-muted-foreground">
              Nenhuma base de conhecimento neste workspace. Crie uma em Conhecimento → Bases.
            </p>
          ) : (
            <div className="space-y-2">
              {(basesQuery.data ?? []).map((base) => (
                <label
                  key={base.id}
                  className="flex cursor-pointer items-start gap-3 rounded-md border p-3 hover:bg-muted/40"
                >
                  <Checkbox
                    checked={selecionadas.includes(base.id)}
                    onCheckedChange={() => alternarBase(base.id)}
                    aria-label={`Usar a base ${base.name}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium">{base.name}</span>
                      <Badge variant="secondary" className="shrink-0">
                        {base.document_count ?? 0} docs
                      </Badge>
                      <Badge variant="outline" className="shrink-0">
                        {base.chunk_count ?? 0} trechos
                      </Badge>
                    </div>
                    {base.description ? (
                      <p className="line-clamp-2 text-meta text-muted-foreground">{base.description}</p>
                    ) : null}
                  </div>
                </label>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-body">
            <ShieldAlert className="h-4 w-4" /> Regras acima de tudo
          </CardTitle>
          <CardDescription>
            Entram no prompt antes do material e antes do pedido. É aqui que mora "o agente nunca
            faz X" — regra não se carrega por busca, porque precisa valer sempre.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {regras.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">
              Nenhuma regra fixa. O agente responde só com as regras gerais da porta.
            </p>
          ) : (
            <ScrollArea className="max-h-64">
              <ul className="space-y-1.5">
                {regras.map((regra, indice) => (
                  <li
                    key={`${indice}-${regra.slice(0, 12)}`}
                    className="flex items-start gap-2 rounded-md bg-muted/50 p-2 text-body-sm"
                  >
                    <span className="flex-1">{regra}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 shrink-0"
                      onClick={() => setRegras((atuais) => atuais.filter((_, i) => i !== indice))}
                      aria-label="Remover regra"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            </ScrollArea>
          )}
          <div className="flex gap-2">
            <Textarea
              value={novaRegra}
              onChange={(evento) => setNovaRegra(evento.target.value)}
              placeholder="Ex.: nunca prometa prazo de produção que não esteja na base."
              rows={2}
              className="flex-1"
            />
            <Button variant="outline" onClick={adicionarRegra} disabled={!novaRegra.trim()}>
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-body">
            <Search className="h-4 w-4" /> Testar o que o agente recebe
          </CardTitle>
          <CardDescription>
            Usa a mesma função da porta única. Se não retornar trecho para a pergunta, o agente
            responderá sem material.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <Input
              value={consulta}
              onChange={(evento) => setConsulta(evento.target.value)}
              placeholder="Ex.: cliente achou caro, como responder?"
              aria-label="Pergunta de teste"
            />
            <Button
              onClick={() => testar.mutate()}
              disabled={!consulta.trim() || testar.isPending}
            >
              {testar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Testar'}
            </Button>
          </div>
          {resultado ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2 text-meta">
                <Badge variant="secondary">{resultado.bases_usadas} base(s)</Badge>
                <Badge variant={resultado.trechos > 0 ? 'default' : 'destructive'}>
                  {resultado.trechos} trecho(s)
                </Badge>
              </div>
              <ScrollArea className="max-h-56 rounded-md border p-3">
                <pre className="whitespace-pre-wrap text-meta text-muted-foreground">
                  {resultado.contexto || 'Nenhum trecho recuperado para esta pergunta.'}
                </pre>
              </ScrollArea>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="flex items-center justify-between gap-2">
        <p className="text-meta text-muted-foreground">
          {selecionadas.length === 0
            ? 'O agente está sem base: ele responde só com o prompt e as regras.'
            : `${selecionadas.length} base(s) ligada(s): ${selecionadas
                .map((id) => basesPorId.get(id) ?? id.slice(0, 8))
                .join(', ')}`}
        </p>
        <Button onClick={() => salvar.mutate()} disabled={salvar.isPending}>
          {salvar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Salvar conhecimento
        </Button>
      </div>
      <Label className="sr-only">Bases e regras do agente</Label>
    </div>
  );
}

export default AgentKnowledgePanel;

