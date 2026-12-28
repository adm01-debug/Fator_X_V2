/**
 * Skills Marketplace — Browse, search, and install agent skills
 * Connects to skill_registry table via skillsRegistryService
 */
import { useState } from 'react';
import { PageHeader } from '@/components/shared/PageHeader';
import { InfoHint } from '@/components/shared/InfoHint';
import { EmptyState } from '@/components/shared/EmptyState';
import { CardGridSkeleton } from '@/components/shared/PageSkeleton';
import { JanelaAviso } from '@/components/shared/JanelaAviso';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Search, Package, Download, Star, CheckCircle2, Shield, Plus } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  installSkill,
  listSkills,
  type AgentSkillDefinition,
} from '@/services/skillsRegistryService';
import { useAgents } from '@/hooks/use-data';
import { toast } from 'sonner';
import { ProgressiveSkillLoaderPanel } from '@/components/skills/ProgressiveSkillLoaderPanel';
import { SkillAttributionBadge } from '@/components/skills/SkillAttributionBadge';
import {
  filterSkillsByLicense,
  normalizeLicenseFilter,
  LICENSE_FILTERS,
  type LicenseFilter,
} from '@/lib/skills/attribution';
import { useFilterPersistence } from '@/hooks/useFilterPersistence';

import { SkillAutoRecommendationsPanel } from '@/components/skills/SkillAutoRecommendationsPanel';

const CATEGORIES = [
  { value: 'all', label: 'Todas' },
  { value: 'tools', label: 'Ferramentas' },
  { value: 'knowledge', label: 'Conhecimento' },
  { value: 'prompts', label: 'Prompts' },
  { value: 'workflows', label: 'Workflows' },
  { value: 'integrations', label: 'Integrações' },
];

const CATEGORY_COLORS: Record<string, string> = {
  tools: 'bg-nexus-cyan/10 text-nexus-cyan border-nexus-cyan/20',
  knowledge: 'bg-nexus-emerald/10 text-nexus-emerald border-nexus-emerald/20',
  prompts: 'bg-nexus-purple/10 text-nexus-purple border-nexus-purple/20',
  workflows: 'bg-nexus-amber/10 text-nexus-amber border-nexus-amber/20',
  integrations: 'bg-primary/10 text-primary border-primary/20',
};

/** Formato persistido no escopo `skills_marketplace`. */
interface MarketplaceFilters extends Record<string, unknown> {
  category: string;
  license: LicenseFilter;
}

const FILTER_DEFAULTS: MarketplaceFilters = { category: 'all', license: 'all' };

/** Skills por carga da lista. */
const PASSO_DO_CATALOGO = 50;
/** O filtro de licença roda aqui no cliente: com ele ligado, a leitura cobre o catálogo. */
const JANELA_COM_LICENCA = 500;

export default function SkillsMarketplacePage() {
  // A busca textual é efêmera de propósito: persistir um termo digitado faria a
  // tela abrir "vazia" na próxima sessão sem explicação. Categoria e licença,
  // ao contrário, são política de curadoria e devem sobreviver ao reload.
  const [search, setSearch] = useState('');
  const { filters, setFilters, syncStatus } = useFilterPersistence<MarketplaceFilters>({
    scope: 'skills_marketplace',
    defaults: FILTER_DEFAULTS,
    storageKey: 'nexus.filters.skills_marketplace',
  });

  // `?categoria=` (atalhos da tela de Ferramentas) vale sobre a preferência salva até o usuário
  // escolher outra categoria.
  const [searchParams, setSearchParams] = useSearchParams();
  const categoriaDoLink = CATEGORIES.find((c) => c.value === searchParams.get('categoria'))?.value;
  const category =
    categoriaDoLink ?? (typeof filters.category === 'string' ? filters.category : 'all');
  // Normaliza na leitura: o payload vem de Cloud/localStorage/outra aba e pode
  // estar corrompido ou vir de uma versão futura do app.
  const license = normalizeLicenseFilter(filters.license);

  const [limite, setLimite] = useState(PASSO_DO_CATALOGO);
  const janela = license === 'all' ? limite : Math.max(limite, JANELA_COM_LICENCA);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['skills_marketplace', search, category, janela],
    queryFn: () =>
      listSkills({
        search: search || undefined,
        category: category === 'all' ? undefined : category,
        limit: janela,
      }),
  });

  // O filtro de licença é aplicado no cliente: a coluna `source_license` é
  // texto livre no banco (aliases como "mit"/"Apache License 2.0" convivem com
  // SPDX), então a normalização precisa acontecer antes da comparação.
  const carregadas = data?.skills.length ?? 0;
  const skills = filterSkillsByLicense(data?.skills ?? [], license);

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <PageHeader
          title="Skills Marketplace"
          description="Descubra e instale habilidades para potencializar seus agentes"
        />
        <Button asChild variant="default" className="gap-2">
          <Link to="/skills/composer">
            <Plus className="h-4 w-4" /> Criar skill
          </Link>
        </Button>
      </div>

      <InfoHint title="O que são Skills?">
        Skills são pacotes de capacidades que podem ser instalados em agentes — ferramentas,
        prompts, bases de conhecimento, workflows e integrações prontos para uso.
      </InfoHint>

      <SkillAutoRecommendationsPanel />

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar skills..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 bg-secondary/50"
          />
        </div>
        <Select
          value={category}
          onValueChange={(value) => {
            if (searchParams.has('categoria')) {
              setSearchParams(
                (prev) => {
                  prev.delete('categoria');
                  return prev;
                },
                { replace: true },
              );
            }
            setFilters((prev) => ({ ...prev, category: value }));
          }}
        >
          <SelectTrigger className="w-[180px] bg-secondary/50">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CATEGORIES.map((c) => (
              <SelectItem key={c.value} value={c.value}>
                {c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={license}
          onValueChange={(value) =>
            setFilters((prev) => ({ ...prev, license: normalizeLicenseFilter(value) }))
          }
        >
          <SelectTrigger className="w-[210px] bg-secondary/50" aria-label="Filtrar por licença">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LICENSE_FILTERS.map((f) => (
              <SelectItem key={f.value} value={f.value} title={f.hint}>
                {f.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {data && (
        <JanelaAviso
          carregados={carregadas}
          total={data.total}
          passo={PASSO_DO_CATALOGO}
          onMais={() => setLimite(janela + PASSO_DO_CATALOGO)}
        >
          Mostrando as {carregadas} skills mais instaladas de {data.total}.
          {license !== 'all' && ' O filtro de licença vale só para as carregadas.'}
        </JanelaAviso>
      )}

      {isLoading ? (
        <CardGridSkeleton count={9} cols={3} />
      ) : isError ? (
        <QueryErrorState
          error={error}
          title="Não foi possível carregar o catálogo de skills"
          onRetry={() => void refetch()}
        />
      ) : skills.length === 0 ? (
        <EmptyState
          icon={Package}
          title="Nenhuma skill encontrada"
          description={
            license === 'all'
              ? 'Tente outro termo de busca ou categoria.'
              : data && data.total > carregadas
                ? `Nenhuma das ${carregadas} skills carregadas está nesta faixa de licença.`
                : 'Nenhuma skill nesta faixa de licença. Tente "Todas as licenças".'
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {skills.map((skill) => (
            <SkillCard key={skill.id} skill={skill} />
          ))}
        </div>
      )}

      {data && data.total > 0 && (
        <p className="text-meta text-muted-foreground text-center">
          {skills.length} de {data.total} skills
          {license !== 'all' && ' (filtro de licença ativo)'}
          {/* 'local' = a preferência ficou só neste navegador (offline ou sem
              sessão). Avisar evita a surpresa de perder o filtro noutra máquina. */}
          {syncStatus === 'local' && ' · preferência salva apenas neste dispositivo'}
        </p>
      )}

      <ProgressiveSkillLoaderPanel />
    </div>
  );
}

function InstallSkillMenu({ skill }: { skill: AgentSkillDefinition }) {
  const queryClient = useQueryClient();
  const { data: agents, isLoading, isError } = useAgents();

  const install = async (agentId: string, agentName: string) => {
    try {
      const inserted = await installSkill(agentId, skill.id);
      if (inserted) toast.success(`"${skill.name}" instalada em ${agentName}`);
      else toast.info(`"${skill.name}" já estava instalada em ${agentName}`);
      await Promise.all(
        [
          ['installed_skills', agentId],
          ['agent_installed_skills', agentId],
          ['skills_marketplace'],
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    } catch (err) {
      toast.error('Erro ao instalar skill', {
        description: (err as { message?: string })?.message,
      });
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="outline" className="h-7 text-meta gap-1">
          <CheckCircle2 className="h-3 w-3" /> Instalar
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-64 overflow-y-auto">
        <DropdownMenuLabel className="text-meta">Instalar em qual agente?</DropdownMenuLabel>
        {!agents?.length ? (
          <DropdownMenuItem disabled className="text-meta">
            {isLoading
              ? 'Carregando agentes…'
              : isError
                ? 'Não foi possível carregar os agentes'
                : 'Nenhum agente criado'}
          </DropdownMenuItem>
        ) : (
          agents.map((agent) => (
            <DropdownMenuItem
              key={agent.id}
              className="text-meta cursor-pointer"
              onSelect={() => void install(agent.id, agent.name)}
            >
              {agent.name}
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SkillCard({ skill }: { skill: AgentSkillDefinition }) {
  const colorClass = CATEGORY_COLORS[skill.category] || 'bg-muted text-muted-foreground';

  return (
    <div className="nexus-card flex flex-col gap-3">
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="text-body-sm font-semibold text-foreground truncate">{skill.name}</h3>
            {skill.is_verified && <Shield className="h-3.5 w-3.5 text-nexus-emerald shrink-0" />}
          </div>
          <p className="text-meta text-muted-foreground line-clamp-2">{skill.description}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <Badge variant="outline" className={`text-meta ${colorClass}`}>
          {skill.category}
        </Badge>
        <span className="text-meta text-muted-foreground">v{skill.version}</span>
        <span className="text-meta text-muted-foreground">por {skill.author}</span>
      </div>

      <SkillAttributionBadge skill={skill} />

      <div className="flex items-center justify-between mt-auto pt-2 border-t border-border/50">
        <div className="flex items-center gap-3 text-meta text-muted-foreground">
          <span className="flex items-center gap-1">
            <Download className="h-3 w-3" /> {skill.install_count}
          </span>
          <span className="flex items-center gap-1">
            <Star className="h-3 w-3" /> {skill.rating.toFixed(1)}
          </span>
        </div>
        <InstallSkillMenu skill={skill} />
      </div>

      {skill.tags && skill.tags.length > 0 && (
        <div className="flex gap-1 flex-wrap">
          {skill.tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="text-meta px-1.5 py-0.5 rounded bg-secondary text-muted-foreground"
            >
              {tag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
