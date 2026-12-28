/**
 * Agent Templates Gallery — fork-in-one-click marketplace.
 * Lista todos os templates de `agentTemplates.ts`, agrupados por categoria,
 * com busca, filtro e ação direta de criar agente a partir do template.
 */
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Search,
  Sparkles,
  Wand2,
  Cpu,
  Wrench,
  Check,
  Rocket,
  Loader2,
  LayoutTemplate,
  Puzzle,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import type { AgentTemplate } from '@/data/agentTemplates';
import { useModelosDeAgente } from '@/hooks/useModelosDeAgente';
import { agenteDoModelo } from '@/lib/agenteDoModelo';
import { ferramentasDoAgente } from '@/data/ferramentasDoMotor';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { TemplateRecommenderCard } from '@/components/agents/TemplateRecommenderCard';
import { TemplateLinkedSkillsPanel } from '@/components/agents/TemplateLinkedSkillsPanel';
import { fetchTemplateLinkCounts } from '@/services/templateSkillLinkService';
import { bulkInstallSkills, MAX_BULK_INSTALL } from '@/services/skillsRegistryService';

import { saveAgent } from '@/lib/agentService';
import { useAuth } from '@/contexts/AuthContext';
import { logger } from '@/lib/logger';

const ALL = 'all';

/** O que o agente já traz ao nascer, lido do próprio modelo. */
function ConteudoDoModelo({ modelo }: { modelo: AgentTemplate }) {
  const ferramentas = ferramentasDoAgente(modelo.config.tools);
  const executaveis = ferramentas.filter((f) => f.enabled);
  const previstas = ferramentas.length - executaveis.length;
  const gatilhos = modelo.config.human_in_loop_triggers ?? [];
  const testes = modelo.config.test_cases ?? [];

  return (
    <div className="space-y-3">
      <h4 className="text-body-sm font-bold flex items-center gap-2 text-foreground">
        <Rocket className="h-4 w-4 text-nexus-purple" />O que já vem pronto
      </h4>
      <div className="grid grid-cols-1 gap-3 text-meta text-muted-foreground">
        <div className="p-3 bg-nexus-emerald/5 border border-nexus-emerald/10 rounded-xl space-y-1">
          <p className="font-bold text-nexus-emerald uppercase">Ferramentas que executam</p>
          <p className="text-foreground">
            {executaveis.length > 0
              ? executaveis.map((f) => f.description).join(' ')
              : 'Nenhuma: o agente responde com a base de conhecimento.'}
          </p>
          {previstas > 0 && (
            <p>{previstas} prevista(s) no modelo ainda não executa(m) e entra(m) desligada(s).</p>
          )}
        </div>
        {gatilhos.length > 0 && (
          <div className="p-3 bg-nexus-amber/5 border border-nexus-amber/10 rounded-xl space-y-1">
            <p className="font-bold text-nexus-amber uppercase">Quando chamar uma pessoa</p>
            <ul className="list-disc pl-4 text-foreground">
              {gatilhos.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          </div>
        )}
        {testes.length > 0 && (
          <div className="p-3 bg-primary/5 border border-primary/10 rounded-xl space-y-1">
            <p className="font-bold text-primary uppercase">Casos de teste</p>
            <ul className="list-disc pl-4 text-foreground">
              {testes.map((c) => (
                <li key={c.name}>{c.name}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AgentTemplatesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>(ALL);
  const { modelos, erro: erroModelos, recarregar } = useModelosDeAgente();
  const [selectedTemplateForDetail, setSelectedTemplateForDetail] = useState<AgentTemplate | null>(
    null,
  );
  const [linkedSkillIds, setLinkedSkillIds] = useState<string[]>([]);

  // As skills marcadas são do modelo aberto: sem limpar, o próximo agente nascia com as do anterior.
  const abrirDetalhe = (t: AgentTemplate | null) => {
    setLinkedSkillIds([]);
    setSelectedTemplateForDetail(t);
  };

  // Contagem de skills vinculadas por template (persistida em template_skill_links).
  const { data: linkCounts } = useQuery({
    queryKey: ['template_skill_link_counts'],
    queryFn: fetchTemplateLinkCounts,
    staleTime: 5 * 60_000,
    retry: false,
  });

  const categories = useMemo(() => {
    const counts: Record<string, number> = { [ALL]: modelos.length };
    for (const t of modelos) {
      counts[t.category] = (counts[t.category] ?? 0) + 1;
    }
    return Object.entries(counts).sort(([a], [b]) =>
      a === ALL ? -1 : b === ALL ? 1 : a.localeCompare(b),
    );
  }, [modelos]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return modelos.filter((t) => {
      if (category !== ALL && t.category !== category) return false;
      if (!q) return true;
      const hay = `${t.name} ${t.description} ${t.tags.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [modelos, search, category]);

  const forkMutation = useMutation({
    mutationFn: async ({ modelo, skillIds }: { modelo: AgentTemplate; skillIds: string[] }) => {
      if (!user) throw new Error('Faça login para criar agentes');
      const saved = await saveAgent(agenteDoModelo(modelo));
      // Instala as skills do Registry vinculadas ao template (best-effort e
      // idempotente: falha na instalação não deve impedir a criação do agente).
      let installed = 0;
      let skipped = 0;
      let rejected = 0;
      let skillsFailed = false;
      if (saved.id && skillIds.length > 0) {
        try {
          const result = await bulkInstallSkills(saved.id, skillIds);
          installed = result.installed.length;
          skipped = result.skipped.length;
          rejected = result.rejected.length;
        } catch (err) {
          skillsFailed = true;
          logger.warn('bulk install linked skills failed', { err });
        }
      }
      return { agent: saved, installed, skipped, rejected, skillsFailed };
    },
    onSuccess: ({ agent, installed, skipped, rejected, skillsFailed }, { modelo: t }) => {
      const description = skillsFailed
        ? 'Agente criado, mas falhou ao instalar as skills vinculadas.'
        : installed + skipped > 0
          ? `${installed} skill(s) instalada(s)${skipped > 0 ? ` · ${skipped} já existente(s)` : ''}. Abrindo no builder…`
          : 'Abrindo no builder…';
      if (skillsFailed) toast.warning(`Agente "${t.name}" criado`, { description });
      else toast.success(`Agente "${t.name}" criado!`, { description });
      // Etapa 202: skills que excederam o teto por lote não podem sumir caladas.
      if (rejected > 0) {
        toast.warning(`${rejected} skill(s) vinculada(s) não foram instaladas`, {
          description: `O limite é de ${MAX_BULK_INSTALL} por lote. Instale as restantes no builder.`,
        });
      }
      queryClient.invalidateQueries({ queryKey: ['agents'] });
      if (agent.id) navigate(`/builder/${agent.id}`);
    },

    onError: (err) => {
      logger.error('fork template failed', err);
      toast.error(err instanceof Error ? err.message : 'Falha ao criar agente');
    },
  });

  return (
    <div className="p-6 sm:p-10 lg:p-12 space-y-8 max-w-[1400px] mx-auto animate-page-enter bg-secondary/5 min-h-screen">
      <div className="bg-card border border-border p-8 rounded-3xl shadow-nexus-sm mb-8 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-primary/[0.03] rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative">
          <div className="flex items-center gap-5">
            <div className="h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center border border-primary/15 shadow-nexus-inner">
              <LayoutTemplate className="h-9 w-9 text-primary" />
            </div>
            <div>
              <h1 className="text-3xl font-heading font-extrabold text-foreground tracking-tight">
                Galeria de Blueprints
              </h1>
              <p className="text-body-sm text-muted-foreground max-w-md">
                Estruturas pré-validadas para acelerar o deploy da sua frota digital
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 h-10 rounded-xl"
            onClick={() => navigate('/agents')}
          >
            <ArrowLeft className="h-4 w-4" /> Voltar aos Agentes
          </Button>
        </div>
      </div>

      <TemplateRecommenderCard onUseTemplate={abrirDetalhe} isBusy={forkMutation.isPending} />

      {erroModelos && (
        <QueryErrorState
          variant="inline"
          title="Os modelos publicados no banco não foram lidos; a lista mostra só os do sistema"
          error={erroModelos}
          onRetry={() => void recarregar()}
        />
      )}

      <div className="flex flex-col md:flex-row md:items-center gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar blueprints por nome, stack ou caso de uso…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-11 bg-card border-border/60 rounded-xl shadow-nexus-sm focus:ring-primary"
          />
        </div>
        <div className="flex items-center gap-2">
          <Badge
            variant="secondary"
            className="gap-1.5 h-11 px-4 rounded-xl bg-primary/10 text-primary border-primary/20 text-meta font-bold uppercase tracking-wider"
          >
            <Sparkles className="h-4 w-4" />
            {filtered.length} Blueprints
          </Badge>
        </div>
      </div>

      <ScrollArea className="w-full whitespace-nowrap">
        <div className="flex gap-2 pb-3">
          {categories.map(([cat, count]) => (
            <Button
              key={cat}
              size="sm"
              variant={cat === category ? 'default' : 'outline'}
              onClick={() => setCategory(cat)}
              className={`gap-1.5 shrink-0 h-9 px-4 rounded-full transition-all ${
                cat === category
                  ? 'shadow-nexus-lg shadow-primary/20'
                  : 'bg-card hover:border-primary/40'
              }`}
            >
              {cat === ALL ? 'Todos os Setores' : cat}
              <Badge
                variant="secondary"
                className={`ml-0.5 h-5 px-1.5 text-meta font-bold tabular-nums rounded-full ${
                  cat === category ? 'bg-primary-foreground/20 text-primary-foreground' : ''
                }`}
              >
                {count}
              </Badge>
            </Button>
          ))}
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>

      {filtered.length === 0 ? (
        <Card className="p-12 text-center border-dashed">
          <Wand2 className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
          <p className="text-body-sm text-muted-foreground">
            Nenhum template encontrado para "{search}"
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 stagger-children">
          {filtered.map((t, i) => (
            <Card
              key={t.id}
              className="nexus-card p-6 flex flex-col group cursor-pointer hover:border-primary/40 transition-all border-border/50 bg-card/80 backdrop-blur-sm shadow-nexus-sm"
              onClick={() => abrirDetalhe(t)}
              style={{ animationDelay: `${i * 40}ms` }}
            >
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-4">
                  <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center text-3xl shrink-0 ring-1 ring-border/40 shadow-nexus-inner group-hover:scale-110 transition-transform duration-500">
                    {t.emoji}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-foreground text-title-sm group-hover:text-primary transition-colors truncate">
                      {t.name}
                    </h3>
                    <div className="flex items-center gap-1.5 text-meta text-muted-foreground font-bold uppercase tracking-wider">
                      <span>{t.category}</span>
                      {(t.config.test_cases?.length ?? 0) > 0 && (
                        <>
                          <span>•</span>
                          <span className="text-nexus-emerald flex items-center gap-0.5">
                            <Check className="h-2.5 w-2.5" /> Roteiro completo
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                {(linkCounts?.counts[t.id] ?? 0) > 0 && (
                  <div
                    className="text-meta font-mono text-muted-foreground bg-secondary/50 px-2 py-0.5 rounded flex items-center gap-1 shrink-0"
                    title="Skills do Registry vinculadas a este template"
                  >
                    <Puzzle className="h-2.5 w-2.5 text-nexus-purple" /> {linkCounts?.counts[t.id]}{' '}
                    skills
                  </div>
                )}
              </div>

              <p className="text-body-sm text-muted-foreground line-clamp-3 mb-6 leading-relaxed flex-1 italic">
                "{t.description}"
              </p>

              <div className="grid grid-cols-2 gap-3 mb-6 p-3 bg-secondary/30 rounded-xl border border-border/40">
                <div className="space-y-1">
                  <p className="text-[9px] font-bold text-muted-foreground uppercase tracking-widest">
                    Base Model
                  </p>
                  <div className="flex items-center gap-1.5 text-meta font-mono text-foreground font-semibold">
                    <Cpu className="h-3 w-3 text-primary" />
                    <span className="truncate">{t.config.model}</span>
                  </div>
                </div>
                <div className="space-y-1">
                  <p className="text-[9px] font-bold text-muted-foreground uppercase tracking-widest">
                    Capabilities
                  </p>
                  <div className="flex items-center gap-1.5 text-meta text-foreground font-semibold">
                    <Wrench className="h-3 w-3 text-primary" />
                    <span className="truncate">
                      {t.config.tools.length > 0
                        ? `${t.config.tools.length} Ferramentas`
                        : 'No Tools'}
                    </span>
                  </div>
                </div>
              </div>

              {t.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-6">
                  {t.tags.slice(0, 3).map((tag) => (
                    <Badge
                      key={tag}
                      variant="outline"
                      className="text-[9px] px-2 py-0 h-5 border-border/60 text-muted-foreground font-bold uppercase"
                    >
                      {tag}
                    </Badge>
                  ))}
                  {t.tags.length > 3 && (
                    <Badge
                      variant="outline"
                      className="text-[9px] px-2 py-0 h-5 border-border/60 text-muted-foreground font-bold"
                    >
                      +{t.tags.length - 3}
                    </Badge>
                  )}
                </div>
              )}

              <Button
                onClick={(e) => {
                  e.stopPropagation();
                  abrirDetalhe(t);
                }}
                disabled={forkMutation.isPending}
                className="w-full nexus-gradient-bg text-primary-foreground gap-2 h-11 rounded-xl shadow-nexus-lg shadow-primary/10 hover:scale-[1.02] transition-all font-bold"
                size="sm"
              >
                <Rocket className="h-4 w-4" />
                Ver Detalhes
              </Button>
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={!!selectedTemplateForDetail}
        onOpenChange={(open) => !open && abrirDetalhe(null)}
      >
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          {selectedTemplateForDetail && (
            <>
              <DialogHeader className="space-y-4">
                <div className="flex items-center gap-4">
                  <div className="h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center text-4xl shadow-nexus-inner border border-primary/10">
                    {selectedTemplateForDetail.emoji}
                  </div>
                  <div className="text-left">
                    <DialogTitle className="text-2xl font-bold">
                      {selectedTemplateForDetail.name}
                    </DialogTitle>
                    <DialogDescription className="flex items-center gap-2 mt-1">
                      <Badge variant="outline" className="text-meta font-bold uppercase">
                        {selectedTemplateForDetail.category}
                      </Badge>
                      <span className="text-meta text-muted-foreground">
                        • {selectedTemplateForDetail.config.model}
                      </span>
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="grid gap-6 py-6 md:grid-cols-2">
                <div className="space-y-6">
                  <div className="space-y-3">
                    <h4 className="text-body-sm font-bold flex items-center gap-2 text-foreground">
                      <LayoutTemplate className="h-4 w-4 text-primary" />
                      Configuração do Blueprint
                    </h4>
                    <div className="bg-secondary/30 rounded-xl p-4 border border-border/50 space-y-4">
                      <div>
                        <p className="text-meta font-bold text-muted-foreground uppercase tracking-widest mb-1">
                          Prompt do Sistema
                        </p>
                        <p className="text-meta text-muted-foreground line-clamp-4 italic bg-background/50 p-2 rounded border border-border/30">
                          {selectedTemplateForDetail.config.system_prompt}
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <p className="text-meta font-bold text-muted-foreground uppercase tracking-widest mb-1">
                            Temperatura
                          </p>
                          <p className="text-body-sm font-mono font-bold text-primary">
                            {selectedTemplateForDetail.config.temperature}
                          </p>
                        </div>
                        <div>
                          <p className="text-meta font-bold text-muted-foreground uppercase tracking-widest mb-1">
                            Ferramentas
                          </p>
                          <p className="text-body-sm font-bold text-foreground">
                            {selectedTemplateForDetail.config.tools.length}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-6">
                  <ConteudoDoModelo modelo={selectedTemplateForDetail} />

                  <TemplateLinkedSkillsPanel
                    template={selectedTemplateForDetail}
                    selectedIds={linkedSkillIds}
                    onChange={setLinkedSkillIds}
                  />
                </div>
              </div>

              <DialogFooter className="flex-col sm:flex-row gap-3">
                <Button
                  variant="outline"
                  onClick={() => abrirDetalhe(null)}
                  className="flex-1 h-12 rounded-xl"
                >
                  Cancelar
                </Button>
                <Button
                  onClick={() => {
                    forkMutation.mutate({
                      modelo: selectedTemplateForDetail,
                      skillIds: linkedSkillIds,
                    });
                    abrirDetalhe(null);
                  }}
                  disabled={forkMutation.isPending}
                  className="flex-[2] h-12 nexus-gradient-bg text-primary-foreground gap-2 rounded-xl shadow-nexus-xl shadow-primary/20 font-bold"
                >
                  {forkMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Rocket className="h-4 w-4" />
                  )}
                  Ativar e Criar Rascunho
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
