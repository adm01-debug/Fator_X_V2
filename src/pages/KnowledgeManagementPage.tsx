import { onActivateKey } from '@/lib/a11y';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/shared/PageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import {
  FileText,
  Globe,
  AlertCircle,
  Plus,
  ExternalLink,
  Eye,
  ThumbsUp,
  Activity,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  listHelpCenters,
  createHelpCenter,
  updateHelpCenter,
  listArticles,
  createArticle,
  deleteArticle,
  listQueryGaps,
  contarRegistros,
  KB_PAGE_SIZE,
  analyzeQueryGaps,
  updateGapStatus,
  getEmbeddingHealth,
  listDeadLetterChunks,
  retryDeadLetterChunk,
} from '@/services/knowledgeManagementService';
import { listKnowledgeBases } from '@/services/knowledgeService';
import { useWorkspaceId } from '@/hooks/use-data';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import type { DbRow } from '@/types/dbRow';

export default function KnowledgeManagementPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [selectedKb, setSelectedKb] = useState<string>('');

  // O workspace ativo por filiação: procurar pelo dono deixava os demais membros sem nada.
  const workspaceQuery = useWorkspaceId();
  const workspaceId = workspaceQuery.data;

  const {
    data: kbsResult,
    isError: kbsError,
    error: kbsErrorObj,
    refetch: refetchKbs,
  } = useQuery({
    queryKey: ['knowledge_bases'],
    queryFn: () => listKnowledgeBases(),
  });
  const kbs = kbsResult?.data ?? [];
  const [limite, setLimite] = useState(KB_PAGE_SIZE);
  const helpCentersQuery = useQuery({
    queryKey: ['help_centers', workspaceId, limite],
    queryFn: () => (workspaceId ? listHelpCenters(workspaceId, limite) : Promise.resolve([])),
    enabled: !!workspaceId,
  });
  const helpCenters = helpCentersQuery.data ?? [];

  const articlesQuery = useQuery({
    queryKey: ['kb_articles', selectedKb, limite],
    queryFn: () => (selectedKb ? listArticles(selectedKb, { limite }) : Promise.resolve([])),
    enabled: !!selectedKb,
  });

  const articles = articlesQuery.data ?? [];

  const gapsQuery = useQuery({
    queryKey: ['kb_gaps', selectedKb, limite],
    queryFn: () =>
      selectedKb ? listQueryGaps(selectedKb, undefined, limite) : Promise.resolve([]),
    enabled: !!selectedKb,
  });
  const gaps = gapsQuery.data ?? [];

  // Mesmo prefixo das listas: o invalidate delas renova o total junto.
  const { data: totalHelpCenters } = useQuery({
    queryKey: ['help_centers', 'total', workspaceId],
    queryFn: () => contarRegistros('help_centers', { workspace_id: workspaceId as string }),
    enabled: !!workspaceId,
  });
  const { data: totalArtigos } = useQuery({
    queryKey: ['kb_articles', 'total', selectedKb],
    queryFn: () => contarRegistros('kb_articles', { knowledge_base_id: selectedKb }),
    enabled: !!selectedKb,
  });
  const { data: totalLacunas } = useQuery({
    queryKey: ['kb_gaps', 'total', selectedKb],
    queryFn: () => contarRegistros('kb_query_gaps', { knowledge_base_id: selectedKb }),
    enabled: !!selectedKb,
  });
  const { data: lacunasAbertas } = useQuery({
    queryKey: ['kb_gaps', 'abertas', selectedKb],
    queryFn: () =>
      contarRegistros('kb_query_gaps', { knowledge_base_id: selectedKb, status: 'open' }),
    enabled: !!selectedKb,
  });

  const rodape = (mostrados: number, total: number | undefined) =>
    total !== undefined && total > mostrados && mostrados > 0 ? (
      <div className="flex items-center justify-center gap-3 text-meta text-muted-foreground">
        Mostrando {mostrados} de {total}
        <Button size="sm" variant="outline" onClick={() => setLimite((l) => l + KB_PAGE_SIZE)}>
          Mostrar mais
        </Button>
      </div>
    ) : null;

  const {
    data: embHealth,
    error: embHealthError,
    isLoading: embHealthLoading,
  } = useQuery({
    queryKey: ['kb_embed_health', workspaceId],
    queryFn: () => getEmbeddingHealth(workspaceId as string),
    enabled: !!workspaceId,
    refetchInterval: 60_000,
  });

  const deadLetterQuery = useQuery({
    queryKey: ['kb_embed_dead_letter', workspaceId],
    queryFn: () => listDeadLetterChunks(workspaceId as string, 20),
    enabled: !!workspaceId && (embHealth?.dead_letter ?? 0) > 0,
  });
  const deadLetter = deadLetterQuery.data ?? [];

  /** Roda a gravação e só anuncia o sucesso depois que o banco confirma. */
  const gravar = async (acao: () => Promise<unknown>, chave: string, sucesso?: string) => {
    try {
      await acao();
      if (sucesso) toast.success(sucesso);
      qc.invalidateQueries({ queryKey: [chave] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível gravar');
    }
  };

  const [retryingId, setRetryingId] = useState<string | null>(null);
  const retryChunk = async (id: string) => {
    setRetryingId(id);
    try {
      await retryDeadLetterChunk(id);
      toast.success('Chunk devolvido à fila de embeddings');
      await qc.invalidateQueries({ queryKey: ['kb_embed_health'] });
      await qc.invalidateQueries({ queryKey: ['kb_embed_dead_letter'] });
    } catch (e) {
      toast.error(`Falha ao reprocessar: ${(e as Error).message}`);
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Gestão de Conhecimento"
        description="Help Centers públicos, artigos, versões, traduções e análise de lacunas"
      />

      {workspaceQuery.isError && (
        <QueryErrorState
          error={workspaceQuery.error}
          onRetry={() => void workspaceQuery.refetch()}
          title="Não foi possível identificar o seu workspace"
        />
      )}

      {kbsError && (
        <QueryErrorState
          error={kbsErrorObj}
          onRetry={() => refetchKbs()}
          title="Não foi possível carregar as bases de conhecimento"
        />
      )}

      <div className="flex items-center gap-3">
        <Label className="text-body-sm">Base de conhecimento:</Label>
        <Select value={selectedKb} onValueChange={setSelectedKb}>
          <SelectTrigger className="w-[300px]">
            <SelectValue placeholder="Selecione uma base..." />
          </SelectTrigger>
          <SelectContent>
            {kbs.map((kb: DbRow) => (
              <SelectItem key={kb.id} value={kb.id}>
                {kb.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Tabs defaultValue="help-centers">
        <TabsList>
          <TabsTrigger value="help-centers">
            <Globe className="h-4 w-4 mr-2" />
            Help Centers
          </TabsTrigger>
          <TabsTrigger value="articles">
            <FileText className="h-4 w-4 mr-2" />
            Artigos
          </TabsTrigger>
          <TabsTrigger value="gaps">
            <AlertCircle className="h-4 w-4 mr-2" />
            Lacunas{' '}
            <Badge variant="secondary" className="ml-2">
              {selectedKb ? (lacunasAbertas ?? '—') : 0}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="embeddings">
            <Activity className="h-4 w-4 mr-2" />
            Embeddings{' '}
            {(embHealth?.dead_letter ?? 0) > 0 && (
              <Badge variant="destructive" className="ml-2">
                {embHealth?.dead_letter}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="help-centers" className="space-y-4 mt-6">
          <div className="flex justify-between items-center">
            <h3 className="text-title-sm font-semibold">Centrais de Ajuda Públicas</h3>
            <CreateHelpCenterDialog
              workspaceId={workspaceId}
              kbs={kbs}
              onCreated={() => qc.invalidateQueries({ queryKey: ['help_centers'] })}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {(
              helpCenters as Array<{
                id: string;
                slug: string;
                title: string;
                description: string | null;
                primary_color: string | null;
                is_published: boolean;
              }>
            ).map((hc) => (
              <div key={hc.id} className="nexus-card">
                <div className="flex items-start justify-between mb-3">
                  <div
                    className="h-10 w-10 rounded-xl flex items-center justify-center"
                    style={{
                      background: `${hc.primary_color ?? '#6366f1'}20`,
                      color: hc.primary_color ?? '#6366f1',
                    }}
                  >
                    <Globe className="h-5 w-5" />
                  </div>
                  <Badge variant={hc.is_published ? 'default' : 'secondary'}>
                    {hc.is_published ? 'Publicado' : 'Rascunho'}
                  </Badge>
                </div>
                <h3 className="text-title-sm font-semibold text-foreground mb-1">{hc.title}</h3>
                <p className="text-meta text-muted-foreground mb-3 line-clamp-2">
                  {hc.description || 'Sem descrição'}
                </p>
                <p className="text-meta text-muted-foreground font-mono mb-3">/help/{hc.slug}</p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1"
                    disabled={!hc.is_published}
                    title={hc.is_published ? undefined : 'Publique antes de visitar'}
                    onClick={() => window.open(`/help/${hc.slug}`, '_blank')}
                  >
                    <ExternalLink className="h-3 w-3 mr-1" />
                    Visitar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void gravar(
                        () => updateHelpCenter(hc.id, { is_published: !hc.is_published }),
                        'help_centers',
                        hc.is_published ? 'Despublicado' : 'Publicado',
                      )
                    }
                  >
                    {hc.is_published ? 'Despublicar' : 'Publicar'}
                  </Button>
                </div>
              </div>
            ))}
            {helpCentersQuery.isError && (
              <div className="col-span-full">
                <QueryErrorState
                  error={helpCentersQuery.error}
                  onRetry={() => void helpCentersQuery.refetch()}
                  title="Não foi possível carregar os Help Centers"
                />
              </div>
            )}
            {helpCentersQuery.isSuccess && helpCenters.length === 0 && (
              <div className="col-span-full text-center text-body-sm text-muted-foreground py-8">
                Nenhum Help Center criado.
              </div>
            )}
          </div>
          {rodape(helpCenters.length, totalHelpCenters)}
        </TabsContent>

        <TabsContent value="articles" className="space-y-4 mt-6">
          <div className="flex justify-between items-center">
            <h3 className="text-title-sm font-semibold">Artigos</h3>
            <CreateArticleDialog
              kbId={selectedKb}
              helpCenters={helpCenters}
              onCreated={(id) => navigate(`/knowledge-management/article/${id}`)}
            />
          </div>
          {!selectedKb ? (
            <div className="text-center text-body-sm text-muted-foreground py-12">
              Selecione uma base de conhecimento.
            </div>
          ) : articlesQuery.isError ? (
            <QueryErrorState
              error={articlesQuery.error}
              onRetry={() => void articlesQuery.refetch()}
              title="Não foi possível carregar os artigos"
            />
          ) : articlesQuery.isLoading ? (
            <p className="text-center text-body-sm text-muted-foreground py-12">Carregando…</p>
          ) : articles.length === 0 ? (
            <div className="text-center text-body-sm text-muted-foreground py-12">
              Nenhum artigo. Crie o primeiro.
            </div>
          ) : (
            <div className="space-y-2">
              {articles.map(
                (a: {
                  id: string;
                  title: string | null;
                  status: string | null;
                  language: string | null;
                  current_version: number | null;
                  view_count: number | null;
                  helpful_count: number | null;
                  updated_at: string | null;
                }) => (
                  <div
                    key={a.id}
                    className="nexus-card flex items-center gap-4 cursor-pointer hover:border-primary/50"
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate(`/knowledge-management/article/${a.id}`)}
                    onKeyDown={onActivateKey(() =>
                      navigate(`/knowledge-management/article/${a.id}`),
                    )}
                  >
                    <FileText className="h-5 w-5 text-primary shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-foreground truncate">{a.title}</p>
                      <p className="text-meta text-muted-foreground">
                        v{a.current_version} • {a.language} • atualizado{' '}
                        {new Date(a.updated_at ?? Date.now()).toLocaleDateString('pt-BR')}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-meta text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Eye className="h-3 w-3" />
                        {a.view_count}
                      </span>
                      <span className="flex items-center gap-1">
                        <ThumbsUp className="h-3 w-3" />
                        {a.helpful_count}
                      </span>
                      <Badge variant={a.status === 'published' ? 'default' : 'secondary'}>
                        {a.status}
                      </Badge>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Excluir o artigo ${a.title ?? 'sem título'}`}
                        onKeyDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirm('Excluir artigo?')) {
                            void gravar(() => deleteArticle(a.id), 'kb_articles', 'Excluído');
                          }
                        }}
                      >
                        ×
                      </Button>
                    </div>
                  </div>
                ),
              )}
            </div>
          )}
          {rodape(articles.length, totalArtigos)}
        </TabsContent>

        <TabsContent value="gaps" className="space-y-4 mt-6">
          <div className="flex justify-between items-center">
            <h3 className="text-title-sm font-semibold">Lacunas de Conhecimento</h3>
            <Button
              onClick={async () => {
                if (!selectedKb) return toast.error('Selecione uma base');
                toast.info('Analisando...');
                try {
                  const res = await analyzeQueryGaps(selectedKb);
                  // Sem a contagem, a edge parou antes de analisar: não é sucesso.
                  if (typeof res?.gaps_recorded !== 'number') {
                    toast.warning('Nenhuma pergunta foi analisada: não há histórico para esta base.');
                    return;
                  }
                  toast.success(
                    `${res.gaps_recorded} lacunas encontradas, ${res.suggestions_generated ?? 0} sugestões geradas`,
                  );
                  qc.invalidateQueries({ queryKey: ['kb_gaps'] });
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : 'Falha');
                }
              }}
            >
              <AlertCircle className="h-4 w-4 mr-2" />
              Analisar Lacunas
            </Button>
          </div>
          {!selectedKb ? (
            <div className="text-center text-body-sm text-muted-foreground py-12">
              Selecione uma base de conhecimento.
            </div>
          ) : gapsQuery.isError ? (
            <QueryErrorState
              error={gapsQuery.error}
              onRetry={() => void gapsQuery.refetch()}
              title="Não foi possível carregar as lacunas"
            />
          ) : gapsQuery.isLoading ? (
            <p className="text-center text-body-sm text-muted-foreground py-12">Carregando…</p>
          ) : gaps.length === 0 ? (
            <div className="text-center text-body-sm text-muted-foreground py-12">
              Nenhuma lacuna. Execute uma análise.
            </div>
          ) : (
            <div className="space-y-2">
              {(
                gaps as Array<{
                  id: string;
                  query: string;
                  occurrences: number;
                  status: string;
                  suggested_topic: string | null;
                  suggested_outline: unknown;
                }>
              ).map((g) => (
                <div key={g.id} className="nexus-card">
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex-1">
                      <p className="font-medium text-foreground">{g.query}</p>
                      <p className="text-meta text-muted-foreground mt-1">
                        {g.occurrences === 1 ? '1 ocorrência' : `${g.occurrences} ocorrências`}
                      </p>
                      {g.suggested_topic && (
                        <div className="mt-3 p-3 rounded-lg bg-primary/5 border border-primary/20">
                          <p className="text-meta font-medium text-primary mb-1">
                            Sugestão de artigo:
                          </p>
                          <p className="text-body-sm font-semibold text-foreground">
                            {g.suggested_topic}
                          </p>
                          {Array.isArray(g.suggested_outline) && (
                            <ul className="mt-2 list-disc list-inside text-meta text-muted-foreground space-y-0.5">
                              {(g.suggested_outline as string[]).map((s, i) => (
                                <li key={i}>{s}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                    <Badge variant={g.status === 'resolved' ? 'default' : 'secondary'}>
                      {g.status}
                    </Badge>
                  </div>
                  <div className="flex gap-2 mt-3">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        if (!g.suggested_topic) return toast.error('Sem sugestão');
                        const slug = g.suggested_topic
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, '-')
                          .slice(0, 60);
                        try {
                          const a = await createArticle({
                            knowledge_base_id: selectedKb,
                            slug,
                            title: g.suggested_topic,
                            content_json: { type: 'doc', content: [] },
                            language: 'pt-BR',
                          });
                          await gravar(
                            () => updateGapStatus(g.id, 'in_progress', a.id),
                            'kb_gaps',
                          );
                          navigate(`/knowledge-management/article/${a.id}`);
                        } catch (e) {
                          toast.error(
                            e instanceof Error ? e.message : 'Não foi possível criar o artigo',
                          );
                        }
                      }}
                    >
                      Criar artigo
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void gravar(() => updateGapStatus(g.id, 'dismissed'), 'kb_gaps')
                      }
                    >
                      Dispensar
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {rodape(gaps.length, totalLacunas)}
        </TabsContent>

        <TabsContent value="embeddings" className="space-y-4 mt-6">
          <div className="flex justify-between items-center">
            <div>
              <h3 className="text-title-sm font-semibold">Saúde dos embeddings</h3>
              <p className="text-body-sm text-muted-foreground">
                Chunks sem vetor nunca são achados pela busca. O backfill tenta 5 vezes e então para
                — aqui você devolve os travados à fila.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                qc.invalidateQueries({ queryKey: ['kb_embed_health'] });
                qc.invalidateQueries({ queryKey: ['kb_embed_dead_letter'] });
              }}
              disabled={embHealthLoading}
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${embHealthLoading ? 'animate-spin' : ''}`} />
              Atualizar
            </Button>
          </div>

          {embHealthError ? (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">Não foi possível ler a saúde dos embeddings</p>
                <p className="text-body-sm text-muted-foreground">
                  {(embHealthError as Error).message}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-lg border p-4">
                <p className="text-body-sm text-muted-foreground">Na fila</p>
                <p className="text-title-md font-semibold">
                  {embHealth?.pending ?? '—'}
                </p>
                <p className="text-caption text-muted-foreground">aguardando o próximo backfill</p>
              </div>
              <div className="rounded-lg border p-4">
                <p className="text-body-sm text-muted-foreground">Falharam, ainda com retry</p>
                <p className="text-title-md font-semibold">
                  {embHealth?.failed_retryable ?? '—'}
                </p>
                <p className="text-caption text-muted-foreground">menos de 5 tentativas</p>
              </div>
              <div className="rounded-lg border border-destructive/40 p-4">
                <p className="text-body-sm text-muted-foreground">Travados (dead-letter)</p>
                <p className="text-title-md font-semibold text-destructive">
                  {embHealth?.dead_letter ?? '—'}
                </p>
                <p className="text-caption text-muted-foreground">5 tentativas ou mais — pararam</p>
              </div>
            </div>
          )}

          {embHealthError || !embHealth ? null : deadLetterQuery.isError ? (
            <QueryErrorState
              error={deadLetterQuery.error}
              onRetry={() => void deadLetterQuery.refetch()}
              title="Não foi possível carregar os chunks travados"
            />
          ) : embHealth.dead_letter === 0 ? (
            <p className="text-body-sm text-muted-foreground rounded-lg border p-6 text-center">
              {embHealth.pending === 0 && embHealth.failed_retryable === 0
                ? 'Nenhum chunk travado. A busca está com todos os trechos indexados.'
                : 'Nenhum chunk travado. Os que estão na fila ainda não aparecem na busca.'}
            </p>
          ) : (
            <div className="space-y-2">
              {deadLetter.map((c: DbRow) => (
                <div
                  key={c.id}
                  className="rounded-lg border p-3 flex items-start justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-body-sm line-clamp-2">
                      {String(c.content ?? '').slice(0, 220) || '(sem conte?do)'}
                    </p>
                    <p className="text-caption text-muted-foreground">
                      documento {String(c.document_id ?? '—')} · chunk #
                      {String(c.chunk_index ?? '—')} · {String(c.embed_attempts)} tentativas
                      {c.embed_last_error ? ` · ${String(c.embed_last_error)}` : ''}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => retryChunk(String(c.id))}
                    disabled={retryingId === String(c.id)}
                  >
                    {retryingId === String(c.id) ? (
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    ) : (
                      <RefreshCw className="h-4 w-4 mr-2" />
                    )}
                    Reprocessar
                  </Button>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function CreateHelpCenterDialog({
  workspaceId,
  kbs,
  onCreated,
}: {
  workspaceId?: string;
  kbs: { id: string; name: string }[];
  onCreated: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    slug: '',
    title: 'Central de Ajuda',
    description: '',
    primary_color: '#6366f1',
    knowledge_base_id: '',
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="h-4 w-4 mr-2" />
          Novo Help Center
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Criar Help Center</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Título</Label>
            <Input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div>
            <Label>Slug (URL pública)</Label>
            <Input
              value={form.slug}
              placeholder="minha-empresa"
              onChange={(e) =>
                setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })
              }
            />
          </div>
          <div>
            <Label>Descrição</Label>
            <Textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div>
            <Label>Base de conhecimento</Label>
            <Select
              value={form.knowledge_base_id}
              onValueChange={(v) => setForm({ ...form, knowledge_base_id: v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Selecione..." />
              </SelectTrigger>
              <SelectContent>
                {kbs.map((k) => (
                  <SelectItem key={k.id} value={k.id}>
                    {k.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Cor primária</Label>
            <Input
              type="color"
              value={form.primary_color}
              onChange={(e) => setForm({ ...form, primary_color: e.target.value })}
              className="h-10"
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            onClick={async () => {
              if (!workspaceId || !form.slug || !form.title)
                return toast.error('Preencha slug e título');
              try {
                await createHelpCenter({
                  workspace_id: workspaceId,
                  ...form,
                  knowledge_base_id: form.knowledge_base_id || null,
                });
                toast.success('Criado');
                setOpen(false);
                onCreated();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : 'Falhou');
              }
            }}
          >
            Criar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreateArticleDialog({
  kbId,
  helpCenters,
  onCreated,
}: {
  kbId: string;
  helpCenters: { id: string; title: string }[];
  onCreated: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: '', slug: '', help_center_id: '', language: 'pt-BR' });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button disabled={!kbId}>
          <Plus className="h-4 w-4 mr-2" />
          Novo Artigo
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Criar Artigo</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Título</Label>
            <Input
              value={form.title}
              onChange={(e) => {
                const t = e.target.value;
                setForm({
                  ...form,
                  title: t,
                  slug: t
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .slice(0, 80),
                });
              }}
            />
          </div>
          <div>
            <Label>Slug</Label>
            <Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
          </div>
          <div>
            <Label>Help Center (opcional)</Label>
            <Select
              value={form.help_center_id}
              onValueChange={(v) => setForm({ ...form, help_center_id: v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Nenhum" />
              </SelectTrigger>
              <SelectContent>
                {helpCenters.map((h) => (
                  <SelectItem key={h.id} value={h.id}>
                    {h.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Idioma</Label>
            <Select value={form.language} onValueChange={(v) => setForm({ ...form, language: v })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pt-BR">Português (BR)</SelectItem>
                <SelectItem value="en">English</SelectItem>
                <SelectItem value="es">Español</SelectItem>
                <SelectItem value="fr">Français</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button
            onClick={async () => {
              if (!form.title || !form.slug) return toast.error('Preencha');
              try {
                const a = await createArticle({
                  knowledge_base_id: kbId,
                  slug: form.slug,
                  title: form.title,
                  language: form.language,
                  help_center_id: form.help_center_id || null,
                  content_json: { type: 'doc', content: [] },
                });
                toast.success('Criado');
                setOpen(false);
                onCreated(a.id);
              } catch (e) {
                toast.error(e instanceof Error ? e.message : 'Falhou');
              }
            }}
          >
            Criar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
