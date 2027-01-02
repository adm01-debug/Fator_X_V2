import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import { SectionTitle, ConfigCard, NexusBadge, SliderField, ToggleField, SelectField } from '../ui';
import { SelectionGrid } from '../ui/SelectionGrid';
import { PipelineFlow } from '../ui/PipelineFlow';
import { CollapsibleCard } from '../ui/CollapsibleCard';
import type { RAGArchitecture, VectorDB } from '@/types/agentTypes';
import type { LucideIcon } from 'lucide-react';
import {
  Archive,
  BarChart3,
  BookOpen,
  Bot,
  Boxes,
  Brain,
  Calculator,
  CheckCircle2,
  Sparkles,
  Database,
  FileText,
  FolderOpen,
  Gem,
  Inbox,
  Info,
  Loader2,
  Microscope,
  Palette,
  Plus,
  Puzzle,
  Scissors,
  Search,
  Settings,
  Network,
  Trash2,
  TreePine,
  Triangle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useState } from 'react';
import { toast } from 'sonner';
import { semanticSearch } from '@/services/searchService';

const RAG_ARCHITECTURES: {
  id: RAGArchitecture;
  icon: LucideIcon;
  title: string;
  description: string;
  badge?: string;
}[] = [
  {
    id: 'naive',
    icon: FileText,
    title: 'Naive RAG',
    description: 'Embed → retrieve → generate. Simples e rápido.',
  },
  {
    id: 'advanced',
    icon: Microscope,
    title: 'Advanced RAG',
    description: 'Com reranking, query expansion e feedback loop.',
  },
  {
    id: 'modular',
    icon: Puzzle,
    title: 'Modular RAG',
    description: 'Pipeline customizável com módulos intercambiáveis.',
  },
  {
    id: 'agentic',
    icon: Bot,
    title: 'Agentic RAG',
    description: 'O agente decide quando e como buscar contexto.',
    badge: 'Recomendado',
  },
  {
    id: 'graph_rag',
    icon: Network,
    title: 'Graph RAG',
    description: 'Combina grafos de conhecimento com recuperação vetorial.',
  },
];

const VECTOR_DBS: { id: VectorDB; icon: LucideIcon; title: string; description: string }[] = [
  { id: 'qdrant', icon: Gem, title: 'Qdrant', description: 'Alto desempenho, filtros avançados.' },
  {
    id: 'pinecone',
    icon: TreePine,
    title: 'Pinecone',
    description: 'Serverless, escalável e gerenciado.',
  },
  { id: 'chroma', icon: Palette, title: 'Chroma', description: 'Open-source, simples de usar.' },
  {
    id: 'pgvector',
    icon: Boxes,
    title: 'pgvector',
    description: 'Extensão PostgreSQL. Sem infra extra.',
  },
  {
    id: 'weaviate',
    icon: Sparkles,
    title: 'Weaviate',
    description: 'Busca híbrida nativa e GraphQL.',
  },
  {
    id: 'lancedb',
    icon: Archive,
    title: 'LanceDB',
    description: 'Serverless e embarcado. Zero config.',
  },
];

const EMBEDDING_MODELS = [
  { value: 'text-embedding-3-large', label: 'text-embedding-3-large (OpenAI)' },
  { value: 'text-embedding-3-small', label: 'text-embedding-3-small (OpenAI)' },
  { value: 'voyage-3', label: 'Voyage 3 (Anthropic)' },
  { value: 'nomic-embed-text', label: 'Nomic Embed Text' },
  { value: 'custom', label: 'Custom' },
];

const RAG_PIPELINE_STEPS = [
  { icon: Inbox, label: 'Ingestão' },
  { icon: Scissors, label: 'Chunking' },
  { icon: Calculator, label: 'Embedding' },
  { icon: Database, label: 'Vector Store' },
  { icon: Search, label: 'Query' },
  { icon: BarChart3, label: 'Reranking' },
  { icon: Brain, label: 'LLM' },
  { icon: CheckCircle2, label: 'Response' },
];

const SOURCE_TYPES = [
  { value: 'pdf', label: 'PDF' },
  { value: 'url', label: 'URL / Website' },
  { value: 'google_drive', label: 'Google Drive' },
  { value: 'notion', label: 'Notion' },
  { value: 'confluence', label: 'Confluence' },
  { value: 'csv', label: 'CSV' },
  { value: 'docx', label: 'DOCX' },
  { value: 'database', label: 'Database' },
  { value: 'api', label: 'API' },
];

export function RAGModule() {
  const agent = useAgentBuilderStore((s) => s.agent);
  const updateAgent = useAgentBuilderStore((s) => s.updateAgent);
  const [testQuery, setTestQuery] = useState('');
  const [isSimulating, setIsSimulating] = useState(false);
  const [simResults, setSimResults] = useState<
    { source: string; chunk: string; score: number }[] | null
  >(null);
  const [erroBusca, setErroBusca] = useState<string | null>(null);

  const handleSimulate = async () => {
    const consulta = testQuery.trim();
    if (!consulta) return;
    setIsSimulating(true);
    setSimResults(null);
    setErroBusca(null);
    try {
      // Etapa 138: busca semântica real, na mesma base ligada ao agente.
      const resposta = await semanticSearch(consulta, {
        knowledgeBaseId: agent.rag_sources[0]?.id ?? null,
        topK: 3,
      });
      setSimResults(
        resposta.results.map((r) => ({
          source: r.document_title ?? r.source_url ?? 'Documento',
          chunk: r.content,
          score: r.similarity,
        })),
      );
      if (resposta.results.length === 0) {
        toast.info('Nenhum trecho encontrado para essa pergunta.');
      }
    } catch (err) {
      const mensagem = err instanceof Error ? err.message : 'Falha ao buscar';
      setErroBusca(mensagem);
      toast.error('A busca falhou');
    } finally {
      setIsSimulating(false);
    }
  };

  const addSource = () => {
    const newSource = {
      id: crypto.randomUUID(),
      name: '',
      type: 'pdf' as const,
      location: '',
      sync_frequency: 'manual' as const,
      enabled: true,
    };
    updateAgent({ rag_sources: [...agent.rag_sources, newSource] });
  };

  const removeSource = (id: string) => {
    updateAgent({ rag_sources: agent.rag_sources.filter((s) => s.id !== id) });
  };

  const updateSource = (id: string, partial: Record<string, unknown>) => {
    updateAgent({
      rag_sources: agent.rag_sources.map((s) => (s.id === id ? { ...s, ...partial } : s)),
    });
  };

  return (
    <div className="space-y-10">
      {/* Seção A — Arquitetura RAG */}
      <section>
        <SectionTitle
          icon={BookOpen}
          title="Arquitetura RAG"
          subtitle="Escolha a abordagem de Retrieval-Augmented Generation do agente."
        />
        <SelectionGrid
          items={RAG_ARCHITECTURES.map((a) => ({
            ...a,
            badge: a.badge ? <NexusBadge color="green">{a.badge}</NexusBadge> : undefined,
          }))}
          value={agent.rag_architecture}
          onChange={(v) => updateAgent({ rag_architecture: v as RAGArchitecture })}
          columns={3}
        />
      </section>

      {/* Seção B — Banco Vetorial */}
      <section>
        <SectionTitle
          icon={Archive}
          title="Banco Vetorial"
          subtitle="Onde os embeddings serão armazenados e consultados."
        />
        <SelectionGrid
          items={VECTOR_DBS}
          value={agent.rag_vector_db}
          onChange={(v) => updateAgent({ rag_vector_db: v as VectorDB })}
          columns={3}
        />
      </section>

      {/* Seção C — Pipeline de Ingestão */}
      <section>
        <SectionTitle
          icon={Settings}
          title="Pipeline de Ingestão"
          subtitle="Configuração de chunking, embedding e indexação."
        />
        <div className="rounded-xl border border-border bg-card p-4 mb-4 overflow-x-auto">
          <PipelineFlow steps={RAG_PIPELINE_STEPS} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SelectField
            label="Modelo de Embedding"
            value={agent.rag_embedding_model}
            onChange={(v) => updateAgent({ rag_embedding_model: v })}
            options={EMBEDDING_MODELS}
          />
          <SliderField
            label="Chunk Size"
            value={agent.rag_chunk_size}
            onChange={(v) => updateAgent({ rag_chunk_size: v })}
            min={100}
            max={2000}
            step={50}
            unit=" tokens"
          />
          <SliderField
            label="Chunk Overlap"
            value={agent.rag_chunk_overlap}
            onChange={(v) => updateAgent({ rag_chunk_overlap: v })}
            min={0}
            max={50}
            step={1}
            unit="%"
          />
        </div>
      </section>

      {/* Seção D — Retrieval Config */}
      <section>
        <SectionTitle
          icon={Search}
          title="Configuração de Retrieval"
          subtitle="Como o agente busca e filtra contexto relevante."
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SliderField
            label="Top K"
            value={agent.rag_top_k}
            onChange={(v) => updateAgent({ rag_top_k: v })}
            min={1}
            max={20}
            step={1}
            description="Número de chunks retornados por busca."
          />
          <SliderField
            label="Threshold de Similaridade"
            value={agent.rag_similarity_threshold}
            onChange={(v) => updateAgent({ rag_similarity_threshold: v })}
            min={0}
            max={100}
            step={1}
            unit="%"
            description="Mínimo de similaridade para incluir um chunk."
          />
        </div>
        <div className="mt-4 space-y-3">
          <ToggleField
            label="Reranker"
            description="Reordena resultados para melhorar relevância."
            checked={agent.rag_reranker}
            onCheckedChange={(v) => updateAgent({ rag_reranker: v })}
          />
          <ToggleField
            label="Busca Híbrida"
            description="Combina busca vetorial com keyword search (BM25)."
            checked={agent.rag_hybrid_search}
            onCheckedChange={(v) => updateAgent({ rag_hybrid_search: v })}
          />
          <ToggleField
            label="Filtragem por Metadados"
            description="Filtra chunks por tags, data, fonte, etc."
            checked={agent.rag_metadata_filtering}
            onCheckedChange={(v) => updateAgent({ rag_metadata_filtering: v })}
          />
        </div>
      </section>

      {/* Seção E — Fontes de Conhecimento */}
      <section>
        <SectionTitle
          icon={FolderOpen}
          title="Fontes de Conhecimento"
          subtitle="Documentos, APIs e bases de dados conectadas ao RAG."
          badge={<NexusBadge color="blue">{agent.rag_sources.length} fontes</NexusBadge>}
        />
        <div className="space-y-3">
          {agent.rag_sources.map((source) => (
            <CollapsibleCard
              key={source.id}
              icon={FileText}
              title={source.name || 'Nova Fonte'}
              subtitle={source.location || 'Sem localização definida'}
              badge={
                <NexusBadge color={source.enabled ? 'green' : 'muted'}>
                  {source.enabled ? 'Ativa' : 'Inativa'}
                </NexusBadge>
              }
            >
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor={`rag-source-name-${source.id}`}
                      className="text-meta font-medium text-foreground"
                    >
                      Nome
                    </label>
                    <Input
                      id={`rag-source-name-${source.id}`}
                      className="w-full rounded-lg border border-border bg-muted/30 px-3 py-2 text-foreground"
                      value={source.name}
                      onChange={(e) => updateSource(source.id, { name: e.target.value })}
                      placeholder="Ex: Base de conhecimento interna"
                    />
                  </div>
                  <SelectField
                    label="Tipo"
                    value={source.type}
                    onChange={(v) => updateSource(source.id, { type: v })}
                    options={SOURCE_TYPES}
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor={`rag-source-location-${source.id}`}
                    className="text-meta font-medium text-foreground"
                  >
                    Localização / URL
                  </label>
                  <Input
                    id={`rag-source-location-${source.id}`}
                    className="w-full rounded-lg border border-border bg-muted/30 px-3 py-2 text-foreground"
                    value={source.location}
                    onChange={(e) => updateSource(source.id, { location: e.target.value })}
                    placeholder="URL, caminho ou connection string"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <SelectField
                    label="Frequência de Sync"
                    value={source.sync_frequency}
                    onChange={(v) => updateSource(source.id, { sync_frequency: v })}
                    options={[
                      { value: 'manual', label: 'Manual' },
                      { value: 'hourly', label: 'A cada hora' },
                      { value: 'daily', label: 'Diário' },
                      { value: 'weekly', label: 'Semanal' },
                    ]}
                    className="flex-1"
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive mt-5 ml-3"
                    onClick={() => removeSource(source.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <ToggleField
                  label="Ativa"
                  checked={source.enabled}
                  onCheckedChange={(v) => updateSource(source.id, { enabled: v })}
                />
              </div>
            </CollapsibleCard>
          ))}
          <Button variant="outline" size="sm" onClick={addSource} className="w-full border-dashed">
            <Plus className="h-4 w-4 mr-2" /> Adicionar Fonte
          </Button>
        </div>
      </section>

      {/* Seção F — Busca real na base do agente */}
      <section>
        <SectionTitle
          icon={Search}
          title="Teste de Retrieval"
          subtitle="Busca de verdade na base de conhecimento ligada ao agente."
        />
        <Card className="p-4 bg-card border-border space-y-4">
          <div className="flex gap-2">
            <Input
              placeholder="Digite uma pergunta para testar a busca..."
              value={testQuery}
              onChange={(e) => setTestQuery(e.target.value)}
              className="text-body-sm"
            />
            <Button
              onClick={handleSimulate}
              disabled={isSimulating || !testQuery.trim()}
              className="gap-2"
            >
              {isSimulating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              Buscar
            </Button>
          </div>

          {erroBusca && (
            <p className="text-meta text-destructive font-medium">A busca falhou: {erroBusca}</p>
          )}

          {simResults && simResults.length === 0 && (
            <p className="text-meta text-muted-foreground">
              Nenhum trecho da base do agente corresponde a essa pergunta.
            </p>
          )}

          {simResults && simResults.length > 0 && (
            <div className="space-y-3 animate-in fade-in slide-in-from-top-2 duration-200">
              <p className="text-meta font-bold text-muted-foreground uppercase flex items-center gap-1.5">
                <CheckCircle2 className="h-3 w-3 text-nexus-green" /> {simResults.length} Chunks
                Recuperados
              </p>
              <div className="grid grid-cols-1 gap-2">
                {simResults.map((res, i) => (
                  <div
                    key={i}
                    className="rounded-lg border border-border bg-muted/20 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <FileText className="h-3 w-3 text-primary" />
                        <span className="text-meta font-bold">{res.source}</span>
                      </div>
                      <Badge variant="outline" className="text-meta font-mono">
                        Score: {res.score.toFixed(2)}
                      </Badge>
                    </div>
                    <p className="text-meta text-muted-foreground italic">"{res.chunk}"</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!simResults && !isSimulating && (
            <div className="flex items-center gap-2 text-meta text-muted-foreground bg-muted/30 p-2 rounded-lg">
              <Info className="h-3.5 w-3.5" />
              Use o simulador para validar o Threshold de Similaridade e o Top K.
            </div>
          )}
        </Card>
      </section>

      {/* Seção G — Quality Panel */}
      <section>
        <SectionTitle
          icon={BarChart3}
          title="Qualidade do RAG"
          subtitle="Resumo da configuração atual do pipeline RAG."
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 sm:grid-cols-4 gap-3">
          <ConfigCard
            icon={Triangle}
            title="Arquitetura"
            description={
              RAG_ARCHITECTURES.find((a) => a.id === agent.rag_architecture)?.title ??
              agent.rag_architecture
            }
          />
          <ConfigCard
            icon={Archive}
            title="Vector DB"
            description={
              VECTOR_DBS.find((d) => d.id === agent.rag_vector_db)?.title ?? agent.rag_vector_db
            }
          />
          <ConfigCard
            icon={FileText}
            title="Fontes"
            description={`${agent.rag_sources.filter((s) => s.enabled).length} ativas`}
          />
          <ConfigCard
            icon={CheckCircle2}
            title="Features"
            description={
              [
                agent.rag_reranker && 'Reranker',
                agent.rag_hybrid_search && 'Híbrida',
                agent.rag_metadata_filtering && 'Metadados',
              ]
                .filter(Boolean)
                .join(', ') || 'Nenhuma'
            }
          />
        </div>
      </section>
    </div>
  );
}
