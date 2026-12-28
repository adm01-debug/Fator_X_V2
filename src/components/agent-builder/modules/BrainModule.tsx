import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import { SectionTitle, SelectionGrid, SliderField, ToggleField, SelectField } from '../ui';
import { NexusBadge } from '../ui/NexusBadge';
import type { LLMModel, ReasoningPattern } from '@/types/agentTypes';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';
import { routeQuery, type RouteResult } from '@/services/modelRouterService';
import { modeloCanonico } from '@/lib/llmModel';
import { getAllSkills, hydrateSkillsFromDB } from '@/services/progressiveSkillLoader';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Sparkles, Loader2, Cpu, Zap, Brain } from 'lucide-react';
import { toast } from 'sonner';
import type { DbRow } from '@/types/dbRow';
import { LLM_PRICE_PER_1M } from '@/lib/llm-price-table.generated';

/**
 * Id do seletor → chave da fonte única de preço (`scripts/llm-price-table.mjs`, gerada de
 * `supabase/functions/_shared/ai-provider.ts`). Os ids com ponto são os que a UI grava no agente;
 * a fonte de preço conhece os mesmos modelos com hífen ou sem versão.
 */
const PRICE_KEY: Record<string, string> = {
  'claude-opus-4.6': 'claude-opus-4',
  'claude-sonnet-4.6': 'claude-sonnet-4',
  'claude-haiku-4.5': 'claude-haiku-4-5',
};

const fmtUsd = (n: number) => `$${Number(n.toFixed(3))}`;

/** Descrição do modelo com o preço da fonte única; sem preço conhecido, devolve a base. */
function descricao(base: string, id: string): string {
  const preco = LLM_PRICE_PER_1M[PRICE_KEY[id] ?? id];
  if (!preco) return base;
  return `${base} · ${fmtUsd(preco[0])}/${fmtUsd(preco[1])} por 1M`;
}

const MODELS = [
  {
    id: 'claude-opus-4.6',
    icon: '🟤',
    title: 'Claude Opus 4.6',
    description: descricao('Anthropic · 200K ctx', 'claude-opus-4.6'),
    badge: <NexusBadge color="orange">Premium</NexusBadge>,
    accentColor: 'hsl(var(--nexus-gold))',
  },
  {
    id: 'claude-sonnet-4.6',
    icon: '🔵',
    title: 'Claude Sonnet 4.6',
    description: descricao('Anthropic · 200K ctx', 'claude-sonnet-4.6'),
    badge: <NexusBadge color="blue">Recomendado</NexusBadge>,
    accentColor: 'hsl(var(--nexus-blue))',
  },
  {
    id: 'claude-haiku-4.5',
    icon: '🟢',
    title: 'Claude Haiku 4.5',
    description: descricao('Anthropic · 200K ctx', 'claude-haiku-4.5'),
    badge: <NexusBadge color="green">Econômico</NexusBadge>,
    accentColor: 'hsl(var(--nexus-green))',
  },
  {
    id: 'gpt-4o',
    icon: '🔴',
    title: 'GPT-4o',
    description: descricao('OpenAI · 128K ctx', 'gpt-4o'),
    badge: <NexusBadge color="red">Premium</NexusBadge>,
    accentColor: 'hsl(var(--nexus-red))',
  },
  {
    id: 'gemini-2.5-pro',
    icon: '🟡',
    title: 'Gemini 2.5 Pro',
    description: descricao('Google · 1M ctx', 'gemini-2.5-pro'),
    badge: <NexusBadge color="yellow">Premium</NexusBadge>,
    accentColor: 'hsl(var(--nexus-yellow))',
  },
  {
    id: 'llama-4',
    icon: '🟣',
    title: 'Llama 4',
    description: descricao('Meta (Open) · 128K ctx', 'llama-4'),
    badge: <NexusBadge color="purple">Open Source</NexusBadge>,
    accentColor: 'hsl(var(--nexus-purple))',
  },
  {
    id: 'huggingface/Qwen/Qwen3-30B-A3B',
    icon: '🤗',
    title: 'Qwen3 30B',
    description: 'HuggingFace · MoE · $0.15/$0.30 por 1M',
    badge: <NexusBadge color="yellow">HF Free</NexusBadge>,
    accentColor: 'hsl(45, 90%, 55%)',
  },
  {
    id: 'huggingface/mistralai/Mistral-Small-24B-Instruct-2501',
    icon: '🤗',
    title: 'Mistral Small 24B',
    description: 'HuggingFace · 24B · $0.10/$0.30 por 1M',
    badge: <NexusBadge color="yellow">HF Free</NexusBadge>,
    accentColor: 'hsl(45, 90%, 55%)',
  },
  {
    id: 'huggingface/meta-llama/Llama-4-Scout-17B-16E-Instruct',
    icon: '🤗',
    title: 'Llama 4 Scout',
    description: 'HuggingFace · 17B MoE · $0.17/$0.40 por 1M',
    badge: <NexusBadge color="yellow">HF Free</NexusBadge>,
    accentColor: 'hsl(45, 90%, 55%)',
  },
];

const REASONING_OPTIONS: {
  id: ReasoningPattern;
  name: string;
  description: string;
  recommended?: boolean;
}[] = [
  {
    id: 'react',
    name: 'ReAct',
    description: 'Raciocina, age, observa e itera. Padrão mais versátil.',
    recommended: true,
  },
  {
    id: 'cot',
    name: 'Chain-of-Thought',
    description: 'Passo-a-passo explícito antes de responder.',
  },
  {
    id: 'tot',
    name: 'Tree-of-Thought',
    description: 'Múltiplos caminhos de raciocínio em paralelo.',
  },
  {
    id: 'reflection',
    name: 'Reflection',
    description: 'Revisa e critica a própria resposta antes de entregar.',
  },
  {
    id: 'plan_execute',
    name: 'Plan & Execute',
    description: 'Cria plano completo, depois executa etapa por etapa.',
  },
  {
    id: 'smolagent',
    name: '🤗 SmolagentRT',
    description:
      'Agente autônomo com 13 ferramentas HF (busca, imagem, áudio, banco, etc). Executa ações reais.',
  },
];

const FALLBACK_OPTIONS = MODELS.map((m) => ({ value: m.id, label: m.title }));

export function BrainModule() {
  const agent = useAgentBuilderStore((s) => s.agent);
  const updateAgent = useAgentBuilderStore((s) => s.updateAgent);
  const [routing, setRouting] = useState(false);
  const [routeResult, setRouteResult] = useState<RouteResult | null>(null);

  // O registro vive em memória e nasce vazio: sem esta leitura o contador seria sempre 0.
  const skillsQuery = useQuery({
    queryKey: ['progressive-skills'],
    queryFn: async () => {
      await hydrateSkillsFromDB();
      return getAllSkills();
    },
    staleTime: 60_000,
  });
  const skills = skillsQuery.data ?? [];

  const handleAutoRoute = async () => {
    const testQuery = agent.mission || agent.persona || 'Analyze complex data and provide insights';
    setRouting(true);
    try {
      const result = await routeQuery(testQuery);
      setRouteResult(result);
      const matchingModel = MODELS.find(
        (m) => result.recommended_model.includes(m.id) || m.id.includes(result.recommended_model),
      );
      if (matchingModel) {
        updateAgent({ model: matchingModel.id as LLMModel });
        toast.success(`Auto-Route: ${matchingModel.title} (${result.tier})`);
      } else {
        toast.info(`Sugestão: ${result.recommended_model} (${result.tier})`);
      }
    } catch {
      toast.error('Auto-Route indisponível, selecione manualmente');
    } finally {
      setRouting(false);
    }
  };

  const modelStats = useMemo(() => {
    // Heurística de performance para visualização
    const intelligence =
      agent.model.includes('opus') || agent.model.includes('pro') || agent.model.includes('gpt-4')
        ? 95
        : agent.model.includes('sonnet')
          ? 85
          : 70;
    const speed =
      agent.model.includes('haiku') ||
      agent.model.includes('flash') ||
      agent.model.includes('gpt-4o-mini')
        ? 95
        : agent.model.includes('sonnet') || agent.model.includes('gpt-4o')
          ? 75
          : 40;
    return { intelligence, speed };
  }, [agent.model]);

  return (
    <div className="space-y-10">
      {/* Seção A — Modelo Principal */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <SectionTitle
            icon="🧠"
            title="Modelo Principal (LLM)"
            subtitle="Selecione o modelo de linguagem que alimentará o cérebro do agente."
          />
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-meta shrink-0"
            onClick={handleAutoRoute}
            disabled={routing}
          >
            {routing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Auto-Route
          </Button>
        </div>
        {routeResult && (
          <div className="mb-4 p-3 rounded-lg border border-primary/20 bg-primary/5 animate-fade-in">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant="outline" className="text-meta">
                Complexidade: {routeResult.complexity.level} (
                {(routeResult.complexity.score * 100).toFixed(0)}%)
              </Badge>
              <Badge variant="outline" className="text-meta">
                Tier: {routeResult.tier}
              </Badge>
              <Badge variant="outline" className="text-meta">
                ~${routeResult.estimated_cost_per_query.toFixed(4)}/query
              </Badge>
            </div>
            {routeResult.alternatives.length > 0 && (
              <p className="text-meta text-muted-foreground mt-1.5">
                Alternativas:{' '}
                {routeResult.alternatives.map((a) => `${a.model} (${a.tier})`).join(', ')}
              </p>
            )}
          </div>
        )}
        <SelectionGrid
          items={MODELS}
          value={modeloCanonico(agent.model) as LLMModel}
          onChange={(id) => updateAgent({ model: id as LLMModel })}
          columns={3}
        />
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-meta font-bold text-muted-foreground uppercase flex items-center gap-1.5">
                <Brain className="h-3 w-3" /> Poder Cognitivo
              </span>
              <span className="text-meta font-bold text-primary">{modelStats.intelligence}%</span>
            </div>
            <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
              <div
                className="h-full bg-primary transition-all duration-500"
                style={{ width: `${modelStats.intelligence}%` }}
              />
            </div>
            <p className="text-meta text-muted-foreground italic">
              Capacidade de raciocínio lógico e aderência a instruções complexas.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-meta font-bold text-muted-foreground uppercase flex items-center gap-1.5">
                <Zap className="h-3 w-3" /> Velocidade de Resposta
              </span>
              <span className="text-meta font-bold text-nexus-blue">{modelStats.speed}%</span>
            </div>
            <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
              <div
                className="h-full bg-nexus-blue transition-all duration-500"
                style={{ width: `${modelStats.speed}%` }}
              />
            </div>
            <p className="text-meta text-muted-foreground italic">
              Latência estimada para tokens por segundo (TPS).
            </p>
          </div>
        </div>
      </section>

      {/* Seção B — Fallback */}
      <section>
        <SectionTitle
          icon="🔄"
          title="Modelo de Fallback"
          subtitle="Modelo alternativo caso o principal falhe ou atinja rate-limit."
        />
        <ToggleField
          label="Ativar fallback automático"
          description="Redireciona para outro modelo em caso de erro ou indisponibilidade."
          checked={!!agent.model_fallback}
          onCheckedChange={(checked) =>
            updateAgent({
              model_fallback: checked
                ? agent.model === 'claude-sonnet-4.6'
                  ? 'claude-haiku-4.5'
                  : 'claude-sonnet-4.6'
                : undefined,
            })
          }
        />
        {agent.model_fallback && (
          <div className="mt-3">
            <SelectField
              label="Modelo de Fallback"
              value={agent.model_fallback}
              onChange={(v) => updateAgent({ model_fallback: v as LLMModel })}
              options={FALLBACK_OPTIONS.filter((o) => o.value !== agent.model)}
              hint="Escolha um modelo diferente do principal."
            />
          </div>
        )}
      </section>

      {/* Seção C — Padrão de Raciocínio */}
      <section>
        <SectionTitle
          icon="💡"
          title="Padrão de Raciocínio"
          subtitle="Como o agente estrutura seu pensamento antes de responder."
        />
        <RadioGroup
          value={agent.reasoning}
          onValueChange={(v) => updateAgent({ reasoning: v as ReasoningPattern })}
          className="space-y-2"
        >
          {REASONING_OPTIONS.map((opt) => (
            <label
              key={opt.id}
              htmlFor={`reasoning-${opt.id}`}
              className={cn(
                'flex items-start gap-3 rounded-lg border p-4 cursor-pointer transition-all duration-200',
                agent.reasoning === opt.id
                  ? 'border-primary bg-primary/5'
                  : 'border-border bg-muted/20 hover:bg-muted/40',
              )}
            >
              <RadioGroupItem id={`reasoning-${opt.id}`} value={opt.id} className="mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-body-sm font-semibold text-foreground">{opt.name}</span>
                  {opt.recommended && <NexusBadge color="green">Recomendado</NexusBadge>}
                </div>
                <p className="text-meta text-muted-foreground mt-0.5">{opt.description}</p>
              </div>
            </label>
          ))}
        </RadioGroup>
      </section>

      {/* Seção D — Parâmetros */}
      <section>
        <SectionTitle
          icon="⚙️"
          title="Parâmetros do Modelo"
          subtitle="Ajuste fino do comportamento de geração."
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <SliderField
            label="Temperature"
            value={agent.temperature}
            onChange={(v) => updateAgent({ temperature: v })}
            min={0}
            max={100}
            step={1}
            description="Baixo = determinístico. Alto = criativo."
          />
          <SliderField
            label="Top-P"
            value={agent.top_p}
            onChange={(v) => updateAgent({ top_p: v })}
            min={0}
            max={100}
            step={1}
            description="Controla a diversidade do vocabulário."
          />
          <SliderField
            label="Max Tokens (K)"
            value={agent.max_tokens}
            onChange={(v) => updateAgent({ max_tokens: v })}
            min={1}
            max={100}
            step={1}
            unit="K"
            description="Limite máximo de tokens na resposta."
          />
          <SliderField
            label="Retry Count"
            value={agent.retry_count}
            onChange={(v) => updateAgent({ retry_count: v })}
            min={0}
            max={10}
            step={1}
            description="Tentativas em caso de falha."
          />
        </div>
      </section>

      {/* Seção E — Progressive Skill Loading */}
      <section>
        <SectionTitle
          icon="🧩"
          title="Progressive Skill Loading"
          subtitle="Skills carregadas dinamicamente no contexto do LLM para economizar tokens."
        />
        <div className="rounded-lg border border-border/50 bg-secondary/20 p-4">
          <div className="flex items-center gap-2 mb-2">
            <Cpu className="h-4 w-4 text-primary" />
            <span className="text-meta font-semibold text-foreground">Skills Registradas</span>
            <Badge variant="secondary" className="text-meta">
              {skillsQuery.data ? skills.length : '—'}
            </Badge>
          </div>
          <p className="text-meta text-muted-foreground">
            O sistema carrega apenas as skills relevantes para cada tarefa, otimizando uso de tokens
            e qualidade da resposta. Skills são selecionadas por matching semântico com a task
            description.
          </p>
          {skillsQuery.isError && (
            <div className="mt-2">
              <QueryErrorState
                variant="inline"
                title="Não foi possível ler as skills"
                error={skillsQuery.error}
                onRetry={skillsQuery.refetch}
              />
            </div>
          )}
          {skills.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-2">
              {skills.slice(0, 10).map((s: DbRow) => (
                <Badge key={s.id} variant="outline" className="text-meta">
                  {s.name}
                </Badge>
              ))}
              {skills.length > 10 && (
                <Badge variant="secondary" className="text-meta">
                  +{skills.length - 10} mais
                </Badge>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
