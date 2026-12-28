import { logger } from '@/lib/logger';
import { useState } from 'react';
import { PageHeader } from '@/components/shared/PageHeader';
import { InfoHint } from '@/components/shared/InfoHint';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Brain,
  Clock,
  Globe,
  User,
  Users,
  Database,
  Plus,
  Trash2,
  Search,
  Loader2,
  Zap,
  Archive,
  Sparkles,
  ListChecks,
} from 'lucide-react';
import { toast } from 'sonner';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addMemory,
  searchMemory,
  forgetMemory,
  listMemories,
  compactMemories,
  promoteMemoryToFact,
} from '@/services/memoryService';
import { AccessControl, DangerousActionDialog } from '@/components/rbac';
import { memorySchema } from '@/lib/validations/agentSchema';
import { MemoryTierBadge, type MemoryTier } from '@/components/memory/MemoryTierBadge';
import { MEMORY_TIERS, TIER_LABEL_PT, tierDaMemoria } from '@/lib/memory/tiers';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const memoryTypes = [
  {
    key: 'short_term',
    icon: Clock,
    title: 'Short-term',
    desc: 'Memória da conversa atual',
    retention: 'Sessão',
    color: 'text-nexus-cyan',
  },
  {
    key: 'episodic',
    icon: Brain,
    title: 'Episódica',
    desc: 'Eventos e interações passadas',
    retention: '90 dias',
    color: 'text-primary',
  },
  {
    key: 'semantic',
    icon: Globe,
    title: 'Semântica',
    desc: 'Conhecimento geral aprendido',
    retention: 'Permanente',
    color: 'text-nexus-emerald',
  },
  {
    key: 'procedural',
    icon: ListChecks,
    title: 'Procedural',
    desc: 'Regras e modos de fazer',
    retention: 'Permanente',
    color: 'text-nexus-emerald',
  },
  {
    key: 'user_profile',
    icon: User,
    title: 'Perfil do Usuário',
    desc: 'Preferências individuais',
    retention: 'Até remoção',
    color: 'text-nexus-amber',
  },
  {
    key: 'team',
    icon: Users,
    title: 'Team / Shared',
    desc: 'Contexto compartilhado entre agentes',
    retention: 'Permanente',
    color: 'text-nexus-glow',
  },
  {
    key: 'fact',
    icon: Sparkles,
    title: 'Fatos',
    desc: 'Memórias promovidas a fato institucional',
    retention: 'Permanente',
    color: 'text-nexus-amber',
  },
  {
    key: 'external',
    icon: Database,
    title: 'Conectores Externos',
    desc: 'Redis, Pinecone, PostgreSQL',
    retention: 'Conforme provider',
    color: 'text-muted-foreground',
  },
];

// Memory service functions are imported from memoryService

export default function MemoryPage() {
  const [activeType, setActiveType] = useState('semantic');
  const [newContent, setNewContent] = useState('');
  const [newSource, setNewSource] = useState('');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [compacting, setCompacting] = useState(false);
  const [tierFilter, setTierFilter] = useState<MemoryTier | 'all'>('all');
  const queryClient = useQueryClient();

  const {
    data: memoryData = { memories: [], total: 0 },
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['agent_memories', activeType, search, tierFilter === 'archive'],
    queryFn: async () => {
      // "Arquivo" mostra as arquivadas do banco; as outras visões só trazem as ativas.
      if (tierFilter === 'archive') {
        const { memories: arquivadas, total } = await listMemories(activeType, 100, 0, true);
        const termo = search.trim().toLowerCase();
        return {
          memories: arquivadas.filter((m) => m.content.toLowerCase().includes(termo)),
          total,
        };
      }
      if (search.trim()) {
        // Busca que falha vira erro na tela: a lista inteira no lugar parecia o resultado dela.
        const results = await searchMemory(search.trim(), activeType, 50);
        return { memories: results, total: results.length };
      }
      return listMemories(activeType, 100);
    },
  });

  const memories = memoryData.memories.filter((entry) => {
    if (tierFilter === 'all') return true;
    return tierDaMemoria(entry) === tierFilter;
  });

  const handleAdd = async () => {
    const result = memorySchema.safeParse({
      content: newContent,
      memory_type: activeType,
      source: newSource || undefined,
    });
    if (!result.success) {
      toast.error(result.error.errors[0]?.message || 'Dados inválidos');
      return;
    }
    setSaving(true);
    try {
      await addMemory(newContent.trim(), activeType, newSource.trim() || 'Manual');
      setNewContent('');
      setNewSource('');
      queryClient.invalidateQueries({ queryKey: ['agent_memories'] });
      toast.success('Memória salva via Memory Engine!');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro inesperado');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await forgetMemory(id);
      queryClient.invalidateQueries({ queryKey: ['agent_memories'] });
      toast.success('Memória removida');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro inesperado');
    }
  };

  const handleCompact = async () => {
    setCompacting(true);
    try {
      const result = await compactMemories(activeType);
      // A edge responde 200 também quando não compacta nada.
      if (!result?.success || !result.summary_preview) {
        toast.info('Nada foi compactado: faltam memórias suficientes ou o resumo não foi gerado.');
        return;
      }
      queryClient.invalidateQueries({ queryKey: ['agent_memories'] });
      toast.success(`Compactação concluída: ${result.compacted} memórias consolidadas`);
    } catch (e) {
      toast.error(e instanceof Error ? `Erro na compactação: ${e.message}` : 'Erro na compactação');
    } finally {
      setCompacting(false);
    }
  };

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Motor de Memória"
        description="Sistema de memória persistente — cada tipo com governança e ciclo de vida próprios"
      />

      <InfoHint title="MemGPT Engine ativado">
        Todas as operações usam a edge function memory-tools (padrão MemGPT/Letta) com suporte a
        save, search, compact e forget.
      </InfoHint>

      {/* Type Selector */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {memoryTypes.map((mt) => {
          const Icon = mt.icon;
          const isActive = activeType === mt.key;
          return (
            <button
              key={mt.key}
              onClick={() => setActiveType(mt.key)}
              className={`nexus-card text-left transition-all ${isActive ? 'ring-1 ring-primary border-primary' : 'hover:border-primary/30'}`}
            >
              <Icon className={`h-5 w-5 mb-2 ${mt.color}`} />
              <div className="text-meta font-semibold text-foreground">{mt.title}</div>
              <div className="text-meta text-muted-foreground mt-0.5">{mt.desc}</div>
            </button>
          );
        })}
      </div>

      {/* Add + Search + Compact */}
      <div className="nexus-card space-y-3">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar memórias por texto..."
              className="pl-9 bg-secondary/50 text-meta"
            />
          </div>
          <Select value={tierFilter} onValueChange={(v) => setTierFilter(v as MemoryTier | 'all')}>
            <SelectTrigger
              className="w-[160px] bg-secondary/50 text-meta shrink-0"
              aria-label="Filtrar por tier"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{TIER_LABEL_PT.all}</SelectItem>
              {MEMORY_TIERS.map((t) => (
                <SelectItem key={t} value={t}>
                  {TIER_LABEL_PT[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant="outline"
            onClick={handleCompact}
            disabled={compacting || activeType === 'fact'}
            className="gap-1.5 text-meta shrink-0"
          >
            {compacting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Archive className="h-3.5 w-3.5" />
            )}
            Compactar
          </Button>
        </div>
        {/* Fato nasce da promoção de uma memória, não de digitação. */}
        {activeType !== 'fact' && (
          <div className="space-y-2">
            <Textarea
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Conteúdo da memória..."
              rows={2}
              className="bg-secondary/50 text-meta"
            />
            <div className="flex gap-2">
              <Input
                value={newSource}
                onChange={(e) => setNewSource(e.target.value)}
                placeholder="Fonte (opcional)"
                className="bg-secondary/50 text-meta flex-1"
              />
              <Button size="sm" onClick={handleAdd} disabled={saving} className="gap-1.5">
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Adicionar
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Entries */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : isError ? (
        <QueryErrorState
          error={error}
          onRetry={() => void refetch()}
          title={
            search.trim() ? 'A busca não foi concluída' : 'Não foi possível carregar as memórias'
          }
        />
      ) : memories.length === 0 && memoryData.memories.length > 0 && tierFilter !== 'all' ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <p className="text-body-sm text-muted-foreground">
            Nenhuma memória no nível {TIER_LABEL_PT[tierFilter]}. Há {memoryData.memories.length} em
            outros níveis.
          </p>
          <Button size="sm" variant="outline" onClick={() => setTierFilter('all')}>
            Limpar filtro
          </Button>
        </div>
      ) : memories.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="h-16 w-16 rounded-2xl bg-nexus-cyan/10 flex items-center justify-center mb-4">
            <Brain className="h-8 w-8 text-nexus-cyan" />
          </div>
          <p className="text-body-sm text-muted-foreground">
            {search
              ? 'Nenhuma memória encontrada para essa busca'
              : 'Nenhuma memória deste tipo ainda. Adicione acima para começar.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {memories.map((entry) => {
            const raw = entry as { pinned?: boolean };
            const tier = tierDaMemoria(entry);
            return (
              <div key={entry.id} className="nexus-card flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <MemoryTierBadge tier={tier} pinned={Boolean(raw.pinned)} />
                  </div>
                  <p className="text-meta text-foreground leading-relaxed">{entry.content}</p>
                  <div className="flex items-center gap-2 mt-1.5 text-meta text-muted-foreground">
                    <span>{entry.source}</span>
                    <span>•</span>
                    <span>{new Date(entry.created_at).toLocaleDateString('pt-BR')}</span>
                    {entry.relevance_score && entry.relevance_score !== 1 && (
                      <>
                        <span>•</span>
                        <span className="flex items-center gap-0.5">
                          <Zap className="h-2.5 w-2.5" />{' '}
                          {(Number(entry.relevance_score) * 100).toFixed(0)}%
                        </span>
                      </>
                    )}
                  </div>
                </div>
                {activeType !== 'fact' && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0"
                    title="Promover a fato (memory-manager)"
                    onClick={async () => {
                      try {
                        await promoteMemoryToFact(entry.id, 0.95);
                        toast.success('Memória promovida a fato');
                        queryClient.invalidateQueries({ queryKey: ['agent_memories'] });
                      } catch (e) {
                        logger.error('promoteMemoryToFact failed', {
                          error: e instanceof Error ? e.message : String(e),
                        });
                        toast.error(e instanceof Error ? e.message : 'Falha ao promover');
                      }
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-nexus-amber" />
                  </Button>
                )}
                <AccessControl permission="knowledge.delete">
                  <DangerousActionDialog
                    trigger={
                      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0">
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    }
                    title="Remover memória"
                    description="Esta ação não pode ser desfeita. A memória será apagada permanentemente do agente."
                    action="delete"
                    resourceType="agent_memory"
                    resourceId={entry.id}
                    resourceName={entry.content.slice(0, 60)}
                    minReasonLength={8}
                    confirmLabel="Remover"
                    onConfirm={async () => {
                      await handleDelete(entry.id);
                    }}
                  />
                </AccessControl>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
