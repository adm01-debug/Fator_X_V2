import { onActivateKey } from '@/lib/a11y';
import { CardGridSkeleton } from '@/components/shared/PageSkeleton';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { QuickActionsBar } from '@/components/shared/QuickActionsBar';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Search,
  BookOpen,
  ArrowRight,
  Database,
  Pencil,
  Trash2,
  Bot,
  FileText,
  Activity,
  Layers,
  Zap,
  Shield,
  Filter,
  BarChart3,
  BrainCircuit,
  RefreshCcw,
  LayoutGrid,
  List,
  Radio,
  ShieldCheck,
  Globe,
  Settings2,
  History,
} from 'lucide-react';
import { useState } from 'react';
import { RagDoisEstagiosPanel } from '@/components/knowledge/RagDoisEstagiosPanel';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  listKnowledgeBases,
  deleteKnowledgeBase,
  listVectorIndexes,
  getChunkEmbeddingStats,
  contarIngestoesPorEtapa,
} from '@/services/knowledgeService';
import { CreateKnowledgeBaseDialog } from '@/components/dialogs/CreateKnowledgeBaseDialog';
import {
  EditKnowledgeBaseDialog,
  type KnowledgeBase,
} from '@/components/dialogs/EditKnowledgeBaseDialog';
import { KnowledgeBaseDetail } from '@/components/knowledge/KnowledgeBaseDetail';
import { AudioUploadDialog } from '@/components/knowledge/AudioUploadDialog';
import { DocOcrDialog } from '@/components/knowledge/DocOcrDialog';
import { RagRerankTestDialog } from '@/components/knowledge/RagRerankTestDialog';
import { IngestionLogsPanel } from '@/components/knowledge/IngestionLogsPanel';
import { IngestionConfigPanel } from '@/components/knowledge/IngestionConfigPanel';
import { VectorSearchResults } from '@/components/knowledge/VectorSearchResults';
import { RagVersionControl } from '@/components/knowledge/RagVersionControl';
import { AccessControl, DangerousActionDialog } from '@/components/rbac';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { QueryErrorState } from '@/components/shared/QueryErrorState';

/** Bases trazidas por vez; "Carregar mais" soma outra página. */
const BASES_POR_VEZ = 50;

// As etapas que a ingestão executa; `etapa` aponta a contagem de `contarIngestoesPorEtapa`.
const pipeline = [
  {
    name: 'Parsing',
    etapa: 'parsing',
    icon: FileText,
    color: 'text-nexus-blue',
    bg: 'bg-nexus-blue/10',
  },
  {
    name: 'Chunking',
    etapa: 'chunking',
    icon: Layers,
    color: 'text-nexus-purple',
    bg: 'bg-nexus-purple/10',
  },
  {
    name: 'Embeddings',
    etapa: 'embeddings',
    icon: BrainCircuit,
    color: 'text-nexus-amber',
    bg: 'bg-nexus-amber/10',
  },
  {
    name: 'Indexing',
    etapa: 'prontos',
    icon: Database,
    color: 'text-primary',
    bg: 'bg-primary/10',
  },
] as const;

export default function KnowledgePage() {
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [showFilters, setShowFilters] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [editKb, setEditKb] = useState<KnowledgeBase | null>(null);
  const [selectedKb, setSelectedKb] = useState<{ id: string; name: string } | null>(null);
  const queryClient = useQueryClient();

  const [limite, setLimite] = useState(BASES_POR_VEZ);
  const {
    data: kbsResult,
    isLoading,
    isError,
    error,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ['knowledge_bases', limite],
    queryFn: () => listKnowledgeBases(limite),
    placeholderData: keepPreviousData,
  });
  const knowledgeBases = kbsResult?.data ?? [];
  const totalDeBases = kbsResult?.total ?? 0;
  const faltamBases = totalDeBases > knowledgeBases.length;

  const etapas = useQuery({
    queryKey: ['document_ingestions', 'por_etapa'],
    queryFn: contarIngestoesPorEtapa,
  });

  // O painel de filtros só aparece quando pedido; sem filtro ativo a lista
  // continua sendo a mesma de antes (nome + busca).
  const statuses = Array.from(
    new Set(knowledgeBases.map((kb) => kb.status).filter(Boolean) as string[]),
  );
  const filtered = knowledgeBases
    .filter((kb) => kb.name.toLowerCase().includes(search.toLowerCase()))
    .filter((kb) => (showFilters && filterStatus !== 'all' ? kb.status === filterStatus : true));

  const handleDelete = async (id: string) => {
    try {
      await deleteKnowledgeBase(id);
      toast.success('Base removida com sucesso');
      refetch();
      queryClient.invalidateQueries({ queryKey: ['admin', 'knowledge_bases'] });
      queryClient.invalidateQueries({ queryKey: ['vector_indexes'] });
      queryClient.invalidateQueries({ queryKey: ['chunk_embedding_stats'] });
    } catch (err) {
      toast.error(`Erro ao deletar: ${err instanceof Error ? err.message : 'Erro desconhecido'}`);
    }
  };

  if (selectedKb) {
    return (
      <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1600px] mx-auto animate-in fade-in slide-in-from-bottom-4 duration-500">
        <KnowledgeBaseDetail
          kbId={selectedKb.id}
          kbName={selectedKb.name}
          onBack={() => setSelectedKb(null)}
        />
      </div>
    );
  }

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-10 max-w-[1440px] mx-auto animate-page-enter">
      {/* Header Elevated 10/10 */}
      <div className="bg-gradient-to-br from-card to-card/50 border border-border/40 p-10 rounded-[2.5rem] shadow-nexus-2xl shadow-primary/5 mb-10 relative overflow-hidden group">
        <div className="absolute top-0 right-0 w-96 h-96 bg-primary/[0.04] rounded-full blur-[100px] -translate-y-1/2 translate-x-1/2 group-hover:bg-primary/[0.06] transition-colors duration-500 pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8 relative">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-7 min-w-0">
            <div className="hidden shrink-0 sm:flex h-20 w-20 rounded-3xl bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center border border-primary/20 shadow-nexus-2xl shadow-primary/10 group-hover:scale-105 transition-transform duration-500">
              <Database className="h-11 w-11 text-primary animate-float" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-3">
                <h1 className="text-4xl font-heading font-black text-foreground tracking-tight sm:text-5xl">
                  Conhecimento & RAG
                </h1>
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-nexus-cyan/10 text-nexus-cyan text-meta font-bold uppercase tracking-widest border border-nexus-cyan/20">
                  <Radio className="h-3 w-3 animate-pulse" /> Neural Network
                </div>
              </div>
              <p className="text-title-sm text-muted-foreground max-w-xl font-medium leading-relaxed">
                Ecossistema de recuperação vetorial. Orquestre o conhecimento dos seus agentes
                através de Retrieval-Augmented Generation em escala industrial.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex flex-col items-end gap-1">
              <div className="flex items-center gap-2 text-nexus-emerald font-black text-body-sm uppercase tracking-tighter">
                <ShieldCheck className="h-4 w-4" /> Vector DB Nominal
              </div>
              <p className="text-meta text-muted-foreground font-bold tracking-widest uppercase">
                Auto-Scaling Ingestion
              </p>
            </div>
            <div className="h-10 w-px bg-border/40 mx-4" />
            <div className="flex flex-wrap items-center justify-end gap-2">
              <CreateKnowledgeBaseDialog onCreated={() => refetch()} />
              <AudioUploadDialog />
              <DocOcrDialog />
              <RagRerankTestDialog />
            </div>
          </div>
        </div>
      </div>

      <Tabs defaultValue="bases" className="space-y-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <TabsList className="bg-secondary/20 p-1 rounded-2xl h-14 border border-border/40">
            <TabsTrigger
              value="bases"
              className="rounded-xl px-6 font-bold h-full data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-nexus-lg gap-2"
            >
              <Database className="h-4 w-4" /> Bases de Conhecimento
            </TabsTrigger>
            <TabsTrigger
              value="tuning"
              className="rounded-xl px-6 font-bold h-full data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-nexus-lg gap-2"
            >
              <Settings2 className="h-4 w-4" /> Pipeline Tuning
            </TabsTrigger>
            <TabsTrigger
              value="search"
              className="rounded-xl px-6 font-bold h-full data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-nexus-lg gap-2"
            >
              <Search className="h-4 w-4" /> Neural Search
            </TabsTrigger>
            <TabsTrigger
              value="rerank"
              className="rounded-xl px-6 font-bold h-full data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-nexus-lg gap-2"
            >
              <Layers className="h-4 w-4" /> Busca com rerank
            </TabsTrigger>
            <TabsTrigger
              value="analytics"
              className="rounded-xl px-6 font-bold h-full data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-nexus-lg gap-2"
            >
              <BarChart3 className="h-4 w-4" /> Ingestion Analytics
            </TabsTrigger>
            <TabsTrigger
              value="versions"
              className="rounded-xl px-6 font-bold h-full data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-nexus-lg gap-2"
            >
              <History className="h-4 w-4" /> Versoes do Pipeline
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="bases" className="m-0 space-y-10 focus-visible:ring-0">
          <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
            <div className="xl:col-span-3 space-y-6">
              <QuickActionsBar
                actions={[
                  { label: 'Agentes', icon: Bot, path: '/agents' },
                  { label: 'Prompts', icon: FileText, path: '/prompts' },
                  { label: 'Workflows', icon: Zap, path: '/workflows' },
                ]}
              />

              <div className="bg-card/30 border border-border/40 p-8 rounded-[3rem] mb-10">
                <div className="mb-8">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center">
                      <RefreshCcw className="h-5 w-5 text-primary" />
                    </div>
                    <h3 className="text-xl font-heading font-black text-foreground">
                      Etapas da ingestão
                    </h3>
                  </div>
                  <p className="mt-2 text-meta text-muted-foreground">
                    {etapas.isError
                      ? 'Não foi possível contar os arquivos por etapa agora. '
                      : 'Quantos arquivos estão em cada etapa agora. '}
                    O andamento de cada arquivo está na aba Ingestion Analytics.
                  </p>
                </div>

                <div className="relative pt-4 pb-2">
                  <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-border/40 -translate-y-[22px] hidden md:block" />
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-8 relative">
                    {pipeline.map((step, i) => (
                      <div key={step.name} className="flex flex-col items-center group">
                        <div
                          className={cn(
                            'h-14 w-14 rounded-2xl flex items-center justify-center relative z-10 transition-all duration-500',
                            'bg-card border border-border/40 shadow-nexus-xl group-hover:scale-110 group-hover:border-primary/40',
                            step.bg,
                          )}
                        >
                          <step.icon
                            className={cn(
                              'h-6 w-6 transition-transform group-hover:rotate-6',
                              step.color,
                            )}
                          />
                          <div className="absolute -top-2 -right-2 h-5 w-5 rounded-lg bg-background border border-border/40 flex items-center justify-center text-meta font-black shadow-nexus-sm">
                            {i + 1}
                          </div>
                        </div>
                        <div className="mt-4 text-center">
                          <p className="text-body-sm font-black text-foreground uppercase tracking-tight">
                            {step.name}
                          </p>
                          <p className="text-meta font-bold text-muted-foreground/60 uppercase tracking-widest mt-1">
                            {etapas.data ? etapas.data[step.etapa].toLocaleString('pt-BR') : '—'}{' '}
                            {step.etapa === 'prontos' ? 'concluídos' : 'na etapa'}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-col md:flex-row items-center justify-between gap-6 mb-8">
                <div className="flex items-center gap-4 w-full md:w-auto">
                  <div className="relative flex-1 md:w-[400px]">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                    <Input
                      placeholder="Pesquisar bases de conhecimento..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="pl-12 h-14 rounded-2xl bg-card border-border/40 focus:ring-primary/20 text-title-sm"
                    />
                  </div>
                  <div className="flex bg-secondary/20 border border-border/40 rounded-2xl p-1 h-14">
                    <Button
                      variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
                      size="icon"
                      className="h-full w-12 rounded-xl"
                      onClick={() => setViewMode('grid')}
                    >
                      <LayoutGrid className="h-5 w-5" />
                    </Button>
                    <Button
                      variant={viewMode === 'list' ? 'secondary' : 'ghost'}
                      size="icon"
                      className="h-full w-12 rounded-xl"
                      onClick={() => setViewMode('list')}
                    >
                      <List className="h-5 w-5" />
                    </Button>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Button
                    variant={showFilters ? 'secondary' : 'outline'}
                    size="lg"
                    onClick={() => setShowFilters((v) => !v)}
                    disabled={statuses.length <= 1}
                    title={
                      statuses.length <= 1
                        ? 'Todas as bases carregadas têm o mesmo status: não há o que filtrar'
                        : undefined
                    }
                    aria-expanded={showFilters}
                    aria-label="Mostrar ou ocultar filtros"
                    className="h-14 px-6 rounded-2xl border-border/40 font-bold gap-2"
                  >
                    <Filter className="h-5 w-5" /> Filtros
                  </Button>
                </div>
              </div>

              {showFilters && statuses.length > 1 && (
                <div
                  className="flex flex-wrap items-center gap-2"
                  role="group"
                  aria-label="Filtrar por status"
                >
                  <Button
                    size="sm"
                    variant={filterStatus === 'all' ? 'secondary' : 'ghost'}
                    onClick={() => setFilterStatus('all')}
                  >
                    Todos
                  </Button>
                  {statuses.map((st) => (
                    <Button
                      key={st}
                      size="sm"
                      variant={filterStatus === st ? 'secondary' : 'ghost'}
                      onClick={() => setFilterStatus(st)}
                    >
                      {st}
                    </Button>
                  ))}
                </div>
              )}

              {isLoading ? (
                <CardGridSkeleton count={6} cols={3} />
              ) : isError ? (
                <QueryErrorState
                  error={error}
                  onRetry={() => refetch()}
                  title="Não foi possível carregar as bases de conhecimento"
                />
              ) : knowledgeBases.length > 0 && filtered.length === 0 ? (
                <p className="py-20 text-center text-body-sm text-muted-foreground">
                  Nenhuma base corresponde à busca
                  {faltamBases
                    ? ` entre as ${knowledgeBases.length} carregadas de ${totalDeBases}. Use "Carregar mais" para procurar no restante.`
                    : '.'}
                </p>
              ) : filtered.length === 0 ? (
                <div className="nexus-card flex flex-col items-center justify-center py-20 text-center bg-card/30 border-dashed">
                  <div className="h-20 w-20 rounded-full bg-secondary/30 flex items-center justify-center mb-6 border border-border/20">
                    <Database className="h-10 w-10 text-muted-foreground/50" />
                  </div>
                  <h2 className="text-title-sm font-bold text-foreground mb-2">
                    Vácuo de Informação Detectado
                  </h2>
                  <p className="text-body-sm text-muted-foreground max-sm mb-6">
                    Sua infraestrutura RAG ainda não possui bases de dados ativas. Comece conectando
                    uma fonte de conhecimento.
                  </p>
                  <CreateKnowledgeBaseDialog onCreated={() => refetch()} />
                </div>
              ) : viewMode === 'grid' ? (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {filtered.map((kb) => (
                    <div
                      key={kb.id}
                      className="nexus-card group cursor-pointer hover:border-primary/40 transition-all hover:shadow-nexus-2xl hover:shadow-primary/5 p-0 overflow-hidden"
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedKb({ id: kb.id, name: kb.name })}
                      onKeyDown={onActivateKey(() => setSelectedKb({ id: kb.id, name: kb.name }))}
                    >
                      <div className="p-5 space-y-4">
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-3">
                            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center border border-primary/10 group-hover:scale-110 transition-transform">
                              <BookOpen className="h-6 w-6 text-primary" />
                            </div>
                            <div>
                              <h3 className="text-body-sm font-bold text-foreground group-hover:text-primary transition-colors">
                                {kb.name}
                              </h3>
                              <div className="flex items-center gap-2 mt-0.5">
                                <Badge
                                  variant="outline"
                                  className="text-[9px] py-0 px-1.5 border-border/40 font-mono"
                                >
                                  {kb.vector_db}
                                </Badge>
                                <span className="text-meta text-muted-foreground">
                                  {kb.embedding_model?.split('-').slice(-1)}
                                </span>
                              </div>
                            </div>
                          </div>
                          <StatusBadge status={kb.status || 'active'} />
                        </div>

                        <p className="text-meta text-muted-foreground line-clamp-2 h-8">
                          {kb.description || 'Base de conhecimento ativa em produção'}
                        </p>

                        <div className="grid grid-cols-2 gap-4 bg-secondary/20 rounded-xl p-3 border border-border/10">
                          <div>
                            <p className="text-body-sm font-bold text-foreground">
                              {kb.document_count ?? 0}
                            </p>
                            <p className="text-meta text-muted-foreground uppercase tracking-tighter">
                              Documentos
                            </p>
                          </div>
                          <div className="border-l border-border/20 pl-4">
                            <p className="text-body-sm font-bold text-foreground">
                              {(kb.chunk_count ?? 0).toLocaleString()}
                            </p>
                            <p className="text-meta text-muted-foreground uppercase tracking-tighter">
                              Segmentos
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Só impede que o clique nos botões abra a base: não é um controle. */}
                      <div
                        role="presentation"
                        onKeyDown={(e) => e.stopPropagation()}
                        className="bg-secondary/10 border-t border-border/30 p-3 flex items-center gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          variant="ghost"
                          size="sm"
                          className="flex-1 h-8 text-meta gap-1.5 hover:bg-primary/5"
                          onClick={() => setEditKb(kb)}
                        >
                          <Pencil className="h-3 w-3" /> Configurar
                        </Button>
                        <AccessControl permission="knowledge.delete">
                          <DangerousActionDialog
                            trigger={
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/5"
                                aria-label={`Excluir a base ${kb.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            }
                            title={`Decompor Base Neural`}
                            description="Esta ação desativará permanentemente o índice vetorial e todos os chunks associados. Agentes vinculados perderão a habilidade de consulta."
                            action="delete"
                            resourceType="knowledge_base"
                            resourceId={kb.id}
                            resourceName={kb.name}
                            confirmText={kb.name}
                            minReasonLength={10}
                            confirmLabel="Confirmar Decomposição"
                            onConfirm={async () => await handleDelete(kb.id)}
                          />
                        </AccessControl>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="nexus-card p-0 overflow-hidden border-border/40">
                  <table className="w-full text-left">
                    <thead className="bg-secondary/30 border-b border-border/40">
                      <tr>
                        <th className="px-6 py-3 text-meta font-bold text-muted-foreground uppercase tracking-widest">
                          Base de Dados
                        </th>
                        <th className="px-6 py-3 text-meta font-bold text-muted-foreground uppercase tracking-widest">
                          Engine / Modelo
                        </th>
                        <th className="px-6 py-3 text-meta font-bold text-muted-foreground uppercase tracking-widest">
                          Volume
                        </th>
                        <th className="px-6 py-3 text-meta font-bold text-muted-foreground uppercase tracking-widest">
                          Status
                        </th>
                        <th className="px-6 py-3 text-meta font-bold text-muted-foreground uppercase tracking-widest text-right">
                          Ações
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/20">
                      {filtered.map((kb) => (
                        <tr
                          key={kb.id}
                          className="hover:bg-primary/5 transition-colors cursor-pointer group"
                          onClick={() => setSelectedKb({ id: kb.id, name: kb.name })}
                        >
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <BookOpen className="h-4 w-4 text-primary" />
                              <span className="text-body-sm font-semibold">{kb.name}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex flex-col">
                              <span className="text-meta font-mono">{kb.vector_db}</span>
                              <span className="text-meta text-muted-foreground">
                                {kb.embedding_model}
                              </span>
                            </div>
                          </td>
                          <td className="px-6 py-4 text-meta">
                            <span className="font-bold">{kb.document_count ?? 0}</span> docs •{' '}
                            <span className="font-bold">
                              {(kb.chunk_count ?? 0).toLocaleString()}
                            </span>{' '}
                            chunks
                          </td>
                          <td className="px-6 py-4">
                            <StatusBadge status={kb.status || 'active'} />
                          </td>
                          <td className="px-6 py-4 text-right">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 group-hover:text-primary"
                              aria-label={`Abrir base de conhecimento ${kb.name}`}
                              onClick={() => setSelectedKb({ id: kb.id, name: kb.name })}
                            >
                              <ArrowRight className="h-4 w-4" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {faltamBases && !isError && (
                <div className="flex items-center justify-center gap-3 text-meta text-muted-foreground">
                  Mostrando {knowledgeBases.length} de {totalDeBases} bases
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isFetching}
                    onClick={() => setLimite((l) => l + BASES_POR_VEZ)}
                  >
                    Carregar mais
                  </Button>
                </div>
              )}
            </div>

            <div className="space-y-6 h-fit">
              <VectorIndexesStatus />

              <div className="nexus-card bg-gradient-to-br from-primary/10 to-transparent border-primary/20 p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-primary" />
                  <h4 className="text-meta font-bold uppercase tracking-widest text-primary">
                    Performance RAG
                  </h4>
                </div>
                <p className="text-meta text-muted-foreground">
                  Latência e precisão de busca ainda não são medidas. Quando a telemetria de
                  consulta existir, os números aparecem aqui.
                </p>
              </div>

              <div className="nexus-card p-5 space-y-4">
                <h4 className="text-meta font-bold uppercase tracking-widest text-muted-foreground text-center">
                  Neural Ecosystem Status
                </h4>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { icon: Globe, color: 'text-nexus-cyan' },
                    { icon: Database, color: 'text-primary' },
                    { icon: Layers, color: 'text-nexus-purple' },
                  ].map((s, i) => (
                    <div
                      key={i}
                      className="flex flex-col items-center justify-center p-3 rounded-xl bg-secondary/20 border border-border/10"
                    >
                      <s.icon className={cn('h-4 w-4 mb-1', s.color)} />
                      <div className="h-1 w-1 rounded-full bg-nexus-emerald animate-pulse" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="tuning" className="m-0 focus-visible:ring-0">
          <IngestionConfigPanel />
        </TabsContent>

        <TabsContent value="search" className="m-0 focus-visible:ring-0">
          <div className="bg-card/30 border border-border/40 p-8 rounded-[3rem]">
            <VectorSearchResults />
          </div>
        </TabsContent>

        <TabsContent value="rerank" className="m-0 focus-visible:ring-0">
          <RagDoisEstagiosPanel />
        </TabsContent>

        <TabsContent value="analytics" className="m-0 focus-visible:ring-0">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            <IngestionLogsPanel className="xl:col-span-2" />
            <VectorIndexesStatus />
          </div>
        </TabsContent>

        <TabsContent value="versions" className="m-0 focus-visible:ring-0">
          <RagVersionControl />
        </TabsContent>
      </Tabs>

      <EditKnowledgeBaseDialog
        kb={editKb}
        open={!!editKb}
        onOpenChange={(open) => {
          if (!open) setEditKb(null);
        }}
        onUpdated={() => refetch()}
      />
    </div>
  );
}

function VectorIndexesStatus() {
  const indices = useQuery({
    queryKey: ['vector_indexes'],
    queryFn: () => listVectorIndexes(),
  });
  const indexes = indices.data?.data ?? [];

  const contagem = useQuery({
    queryKey: ['chunk_embedding_stats'],
    queryFn: getChunkEmbeddingStats,
  });
  const chunkStats = contagem.data;

  return (
    <div className="nexus-card bg-card/50 backdrop-blur-sm border-border/40 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-meta font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-2">
          <BrainCircuit className="h-4 w-4 text-primary" /> Monitoramento Neural
        </h3>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger>
              <Activity className="h-3.5 w-3.5 text-muted-foreground" />
            </TooltipTrigger>
            <TooltipContent>
              Estatísticas em tempo real do processamento de embeddings
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>

      {contagem.isError ? (
        <QueryErrorState
          variant="inline"
          error={contagem.error}
          onRetry={() => void contagem.refetch()}
          title="Não foi possível contar os trechos"
        />
      ) : chunkStats ? (
        <div className="grid grid-cols-1 gap-3">
          <div className="flex items-center justify-between p-3 rounded-xl bg-nexus-emerald/5 border border-nexus-emerald/20">
            <div>
              <p className="text-body-sm font-bold text-nexus-emerald">
                {chunkStats.done.toLocaleString()}
              </p>
              <p className="text-meta text-muted-foreground uppercase">Sincronizados</p>
            </div>
            <div className="h-8 w-8 rounded-full bg-nexus-emerald/10 flex items-center justify-center">
              <Shield className="h-4 w-4 text-nexus-emerald" />
            </div>
          </div>
          <div className="flex items-center justify-between p-3 rounded-xl bg-nexus-amber/5 border border-nexus-amber/20">
            <div>
              <p className="text-body-sm font-bold text-nexus-amber">
                {chunkStats.pending.toLocaleString()}
              </p>
              <p className="text-meta text-muted-foreground uppercase">Na Fila</p>
            </div>
            <div className="h-8 w-8 rounded-full bg-nexus-amber/10 flex items-center justify-center animate-pulse">
              <RefreshCcw className="h-4 w-4 text-nexus-amber" />
            </div>
          </div>
          {chunkStats.failed > 0 && (
            <div className="p-3 rounded-xl bg-destructive/5 border border-destructive/30">
              <p className="text-body-sm font-bold text-destructive">
                {chunkStats.failed.toLocaleString()}
              </p>
              <p className="text-meta text-muted-foreground uppercase">
                Com falha: a busca não os encontra
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="h-20 flex items-center justify-center">
          <RefreshCcw className="h-5 w-5 animate-spin text-muted-foreground/30" />
        </div>
      )}

      {indices.isError && (
        <QueryErrorState
          variant="inline"
          error={indices.error}
          onRetry={() => void indices.refetch()}
          title="Não foi possível carregar os índices vetoriais"
        />
      )}
      {indexes.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-border/20">
          <p className="text-meta font-bold text-muted-foreground uppercase tracking-tight mb-2">
            Índices Vetoriais
          </p>
          {indexes.map((idx) => (
            <div
              key={idx.id}
              className="group p-2.5 rounded-lg bg-secondary/30 border border-border/10 hover:border-primary/30 transition-colors"
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-meta font-bold truncate max-w-[120px]">
                  {(idx.knowledge_bases as { name?: string } | null)?.name || 'Índice Ativo'}
                </span>
                <Badge
                  variant="outline"
                  className="text-[8px] h-4 py-0"
                >
                  {idx.status ?? 'sem status'}
                </Badge>
              </div>
              <div className="flex items-center gap-2 text-[9px] text-muted-foreground font-mono">
                <span className="bg-background/50 px-1 rounded">{idx.provider}</span>
                <span>{idx.dimensions}d</span>
                <span className="truncate">{idx.model}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
