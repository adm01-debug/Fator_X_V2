import { logger } from '@/lib/logger';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Bot,
  Plus,
  Search,
  Filter,
  BookOpen,
  GitBranch,
  Activity,
  Download,
  Upload,
  Trash2,
  Archive,
  CheckSquare,
  X,
  Network,
} from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useState, useCallback, useRef, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listAgents, cloneAgent, autoTagAgent } from '@/lib/agentService';
import { useAgents } from '@/hooks/use-data';
import { useAuth } from '@/contexts/AuthContext';
import type { Tables } from '@/integrations/supabase/types';
import {
  exportAgentToJSON,
  downloadJSON,
  importAgentFromJSON,
  readFileAsText,
} from '@/lib/agentExportImport';
import { bulkUpdateStatus, bulkDelete } from '@/lib/agentBulkActions';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AccessControl, DangerousActionDialog } from '@/components/rbac';
import { AgentCard } from '@/components/agents/AgentCard';
import { EmptyState } from '@/components/shared/EmptyState';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { SkeletonLoader } from '@/components/shared/SkeletonLoader';
import { cn } from '@/lib/utils';
import { PageHeader } from '@/components/shared/PageHeader';
import { toastError } from '@/lib/feedback';

type AgentRow = Tables<'agents'>;

const FAV_KEY = 'nexus-fav-agents';
function getFavorites(): string[] {
  try {
    return JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
  } catch (err) {
    logger.error('Operation failed:', err);
    return [];
  }
}
function toggleFavorite(id: string): string[] {
  const prev = getFavorites();
  const next = prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id];
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(next));
  } catch {
    /* quota */
  }
  return next;
}

export default function AgentsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [favorites, setFavorites] = useState<string[]>(getFavorites);
  const [cloning, setCloning] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectionMode = selectedIds.size > 0;

  // useAgents available for cross-component data sharing
  const { data: _allAgentsCache } = useAgents();

  const {
    data: agents = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['agents', statusFilter],
    queryFn: () => listAgents(statusFilter),
    enabled: !!user,
  });

  const filtered = useMemo(
    () =>
      agents.filter(
        (a) =>
          a.name.toLowerCase().includes(search.toLowerCase()) ||
          (a.tags ?? []).some((t) => t.toLowerCase().includes(search.toLowerCase())),
      ),
    [agents, search],
  );

  const handleToggleFav = useCallback((e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setFavorites(toggleFavorite(id));
  }, []);

  const handleClone = useCallback(
    async (e: React.MouseEvent, agent: AgentRow) => {
      e.stopPropagation();
      setCloning(agent.id);
      try {
        await cloneAgent(agent);
        toast.success('Agente clonado!');
        queryClient.invalidateQueries({ queryKey: ['agents'] });
      } catch (err) {
        toastError('clonar', err);
      } finally {
        setCloning(null);
      }
    },
    [queryClient],
  );

  const handleAutoTag = useCallback(
    async (e: React.MouseEvent, agent: AgentRow) => {
      e.stopPropagation();
      try {
        const result = await autoTagAgent(agent);
        if (result.added === 0) {
          toast.info('Nenhuma tag nova detectada');
          return;
        }
        toast.success(`${result.added} tags adicionadas automaticamente`);
        queryClient.invalidateQueries({ queryKey: ['agents'] });
      } catch (err) {
        toastError('auto-tag', err);
      }
    },
    [queryClient],
  );

  const handleExport = useCallback((e: React.MouseEvent, agent: AgentRow) => {
    e.stopPropagation();
    const json = exportAgentToJSON(agent);
    const safeName = agent.name.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
    downloadJSON(json, `agent_${safeName}.json`);
    toast.success(`"${agent.name}" exportado com sucesso`);
  }, []);

  const handleImport = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await readFileAsText(file);
        const id = await importAgentFromJSON(text);
        toast.success('Agente importado com sucesso!');
        queryClient.invalidateQueries({ queryKey: ['agents'] });
        navigate(`/builder/${id}`);
      } catch (err) {
        toastError('importar', err);
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [queryClient, navigate],
  );

  const toggleSelect = useCallback((e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    setSelectedIds(new Set(filtered.map((a) => a.id)));
  }, [filtered]);

  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

  const handleBulkArchive = useCallback(async () => {
    setBulkLoading(true);
    try {
      await bulkUpdateStatus(Array.from(selectedIds), 'archived');
      toast.success(`${selectedIds.size} agente(s) arquivado(s)`);
      setSelectedIds(new Set());
      queryClient.invalidateQueries({ queryKey: ['agents'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro');
    } finally {
      setBulkLoading(false);
    }
  }, [selectedIds, queryClient]);

  const handleBulkDelete = useCallback(async () => {
    setBulkLoading(true);
    try {
      await bulkDelete(Array.from(selectedIds));
      toast.success(`${selectedIds.size} agente(s) removido(s)`);
      setSelectedIds(new Set());
      queryClient.invalidateQueries({ queryKey: ['agents'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro');
    } finally {
      setBulkLoading(false);
    }
  }, [selectedIds, queryClient]);

  const handleBulkExport = useCallback(() => {
    const selected = agents.filter((a) => selectedIds.has(a.id));
    selected.forEach((agent) => {
      const json = exportAgentToJSON(agent);
      const safeName = agent.name.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
      downloadJSON(json, `agent_${safeName}.json`);
    });
    toast.success(`${selected.length} agente(s) exportado(s)`);
  }, [selectedIds, agents]);

  const sorted = [...filtered].sort((a, b) => {
    const aFav = favorites.includes(a.id) ? 1 : 0;
    const bFav = favorites.includes(b.id) ? 1 : 0;
    if (aFav !== bFav) return bFav - aFav;
    return 0;
  });

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-8 max-w-[1440px] mx-auto animate-page-enter">
      {/* Header Elevated 10/10 */}
      <PageHeader
        title="Agentes"
        description="Crie, acompanhe e ajuste seus agentes. Gerencie, monitore e escale seus"
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <AccessControl permission="agents.create">
              <Button
                variant="outline"
                size="lg"
                className="gap-2.5 h-10 px-6 rounded-xl bg-background/50 border-border/50 hover:bg-background hover:border-primary/30 transition-all duration-200"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-5 w-5 text-muted-foreground" />
                <span className="font-bold">Importar</span>
              </Button>
            </AccessControl>
            <Input
              ref={fileInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={handleImport}
            />
            <AccessControl permission="agents.create">
              <Button
                onClick={() => navigate('/agents/new')}
                variant="gradient"
                size="sm"
                className="gap-2 group"
              >
                <Plus className="h-4 w-4 transition-transform duration-200 group-hover:rotate-90" />
                Criar Agente
              </Button>
            </AccessControl>
          </div>
        }
      />

      {/* Atalhos (E073): uma linha de botões compactos no lugar de sete cartões de 74 px. */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {[
          {
            label: 'Conhecimento',
            icon: BookOpen,
            path: '/knowledge',
            color: 'text-nexus-blue',
            bg: 'bg-nexus-blue/10',
          },
          {
            label: 'Workflows',
            icon: GitBranch,
            path: '/workflows',
            color: 'text-nexus-purple',
            bg: 'bg-nexus-purple/10',
          },
          {
            label: 'Monitoramento',
            icon: Activity,
            path: '/monitoring',
            color: 'text-nexus-emerald',
            bg: 'bg-nexus-emerald/10',
          },
          {
            label: 'Voz & Áudio',
            icon: Bot,
            path: '/voice-agents',
            color: 'text-nexus-orange',
            bg: 'bg-nexus-orange/10',
          },
          {
            label: 'Visão',
            icon: Search,
            path: '/vision',
            color: 'text-nexus-cyan',
            bg: 'bg-nexus-cyan/10',
          },
          {
            label: 'Templates',
            icon: BookOpen,
            path: '/agents/templates',
            color: 'text-nexus-rose',
            bg: 'bg-nexus-rose/10',
          },
          {
            label: 'Enxame (A2A)',
            icon: Network,
            path: '/agents/swarm',
            color: 'text-nexus-amber',
            bg: 'bg-nexus-amber/10',
          },
        ].map((action) => (
          <button
            type="button"
            key={action.path}
            onClick={() => navigate(action.path)}
            className="flex shrink-0 items-center gap-2 rounded-lg border border-border/40 bg-card px-3 py-1.5 text-meta font-medium text-foreground transition-colors hover:border-primary/30 hover:text-primary"
          >
            <span className={cn('flex h-5 w-5 items-center justify-center rounded-md', action.bg)}>
              <action.icon className={cn('h-3.5 w-3.5', action.color)} aria-hidden />
            </span>
            {action.label}
          </button>
        ))}
      </div>

      {/* Bulk Actions Bar */}
      {selectionMode && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-primary/5 border border-primary/20 animate-fade-in">
          <CheckSquare className="h-4 w-4 text-primary" />
          <span className="text-body-sm font-medium text-foreground">
            {selectedIds.size} selecionado(s)
          </span>
          <div className="flex-1" />
          <Button variant="outline" size="sm" className="gap-1.5 h-8 text-meta" onClick={selectAll}>
            Selecionar todos
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 h-8 text-meta"
            onClick={handleBulkExport}
            disabled={bulkLoading}
          >
            <Download className="h-3 w-3" /> Exportar
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 h-8 text-meta"
            onClick={handleBulkArchive}
            disabled={bulkLoading}
          >
            <Archive className="h-3 w-3" /> Arquivar
          </Button>
          <AccessControl permission="agents.delete">
            <DangerousActionDialog
              trigger={
                <Button
                  variant="destructive"
                  size="sm"
                  className="gap-1.5 h-8 text-meta"
                  disabled={bulkLoading}
                >
                  <Trash2 className="h-3 w-3" /> Excluir
                </Button>
              }
              title={`Excluir ${selectedIds.size} agente(s)`}
              description={
                <>
                  <p>Esta ação é irreversível.</p>
                  <p>Conversas e logs históricos ficarão órfãos.</p>
                </>
              }
              action="bulk_delete"
              resourceType="agents"
              resourceName={`${selectedIds.size} agente(s)`}
              minReasonLength={15}
              requirePassword={true}
              confirmLabel="Excluir Permanentemente"
              metadata={{ count: selectedIds.size, ids: Array.from(selectedIds) }}
              onConfirm={async () => {
                await handleBulkDelete();
              }}
            />
          </AccessControl>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-7"
            onClick={clearSelection}
            aria-label="Fechar"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <h2 className="text-title-sm font-bold text-foreground flex items-center gap-2">
          Seus agentes
          <Badge variant="secondary" className="font-mono text-meta">
            {sorted.length}
          </Badge>
        </h2>
        <div className="flex items-center gap-3">
          <div className="relative w-full md:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por nome ou tag..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-10 rounded-xl bg-card border-border shadow-nexus-sm focus:ring-primary"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger
              className="w-[160px] h-10 rounded-xl bg-card border-border shadow-nexus-sm"
              aria-label="Filtrar Status"
            >
              <Filter className="h-3.5 w-3.5 mr-2 text-muted-foreground" />
              <SelectValue placeholder="Filtrar Status" />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              <SelectItem value="all">Todos os Status</SelectItem>
              <SelectItem value="draft">Rascunho</SelectItem>
              <SelectItem value="configured">Configurado</SelectItem>
              <SelectItem value="testing">Testando</SelectItem>
              <SelectItem value="staging">Staging</SelectItem>
              <SelectItem value="production">Produção</SelectItem>
              <SelectItem value="archived">Arquivado</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {isLoading ? (
        <SkeletonLoader variant="card-grid" count={6} />
      ) : !user ? (
        <div className="flex flex-col items-center justify-center py-20 text-center animate-fade-in-up">
          <div className="relative mb-6">
            <div className="h-20 w-20 rounded-xl bg-gradient-to-br from-primary/10 to-accent/10 flex items-center justify-center border border-primary/10">
              <Bot className="h-10 w-10 text-primary" />
            </div>
          </div>
          <h2 className="text-title-sm font-heading font-semibold text-foreground mb-1">
            Faça login para ver seus agentes
          </h2>
          <p className="text-body-sm text-muted-foreground mb-6 max-w-md">
            Seus agentes são salvos na nuvem e vinculados à sua conta.
          </p>
          <Button onClick={() => navigate('/auth')} className="text-primary-foreground gap-2">
            Entrar
          </Button>
        </div>
      ) : isError ? (
        <QueryErrorState
          error={error}
          onRetry={() => refetch()}
          title="Não foi possível carregar seus agentes"
        />
      ) : sorted.length === 0 ? (
        <EmptyState
          icon={search || statusFilter !== 'all' ? Search : Bot}
          title={
            search || statusFilter !== 'all'
              ? 'Nenhum agente encontrado'
              : 'Você ainda não tem agentes'
          }
          description={
            search || statusFilter !== 'all'
              ? 'Tente ajustar os filtros ou o termo de busca para encontrar o que procura.'
              : 'Comece sua jornada criando seu primeiro agente autônomo para automatizar processos complexos.'
          }
          actionLabel="Criar Primeiro Agente"
          onAction={() => navigate('/agents/new')}
          secondaryLabel={
            search || statusFilter !== 'all' ? 'Limpar Filtros' : 'Explorar Templates'
          }
          onSecondary={() => {
            if (search || statusFilter !== 'all') {
              setSearch('');
              setStatusFilter('all');
            } else {
              navigate('/agents/templates');
            }
          }}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3 stagger-children">
          {sorted.map((agent) => (
            <AgentCard
              key={agent.id}
              agent={agent}
              isFav={favorites.includes(agent.id)}
              isSelected={selectedIds.has(agent.id)}
              selectionMode={selectionMode}
              cloning={cloning === agent.id}
              onToggleFav={handleToggleFav}
              onClone={handleClone}
              onAutoTag={handleAutoTag}
              onExport={handleExport}
              onToggleSelect={toggleSelect}
              onNavigate={() => navigate(`/builder/${agent.id}`)}
              onNavigateHistory={(id) => navigate(`/agents/${id}/versions`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
