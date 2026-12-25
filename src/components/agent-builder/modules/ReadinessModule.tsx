import { useMemo } from 'react';
import { computeReadiness } from '@/lib/agentReadinessScore';
import { SectionTitle, ProgressBar } from '../ui';
import { Button } from '@/components/ui/button';
import { ExternalLink } from 'lucide-react';
import { NexusRadarChart } from '../ui/NexusRadarChart';
import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import { LIFECYCLE_STAGES } from '@/data/agentBuilderData';

const MATURITY_COLORS: Record<string, string> = {
  prototype: 'hsl(var(--nexus-red))',
  tested: 'hsl(var(--nexus-orange))',
  staging: 'hsl(var(--nexus-yellow))',
  production_ready: 'hsl(var(--nexus-green))',
};

const MATURITY_LABELS: Record<string, string> = {
  prototype: 'Prototype',
  tested: 'Tested',
  staging: 'Staging',
  production_ready: 'Production Ready',
};

export function ReadinessModule() {
  const { agent, setActiveTab } = useAgentBuilderStore();
  const readiness = useMemo(() => computeReadiness(agent), [agent]);

  const radarData = Object.entries(readiness.categories).map(([key, cat]) => ({
    subject: key.charAt(0).toUpperCase() + key.slice(1),
    value: cat.score,
    max: cat.max,
  }));

  return (
    <div className="space-y-8">
      <SectionTitle className="h-4 w-4"
        icon="🏆"
        title="Score de Prontidão"
        subtitle="Avaliação completa de produção e maturidade"
      />

      {/* Score Central */}
      <div className="flex flex-col md:flex-row gap-6 items-center">
        <div className="flex flex-col items-center justify-center p-8 rounded-2xl border border-border bg-card min-w-[200px]">
          <span
            className="text-6xl font-bold"
            style={{ color: MATURITY_COLORS[readiness.maturity_level] }}
          >
            {readiness.total}
          </span>
          <span className="text-body-sm text-muted-foreground mt-1">/ 100</span>
          <span
            className="mt-2 px-3 py-1 rounded-full text-meta font-semibold"
            style={{
              background: `${MATURITY_COLORS[readiness.maturity_level]}20`,
              color: MATURITY_COLORS[readiness.maturity_level],
            }}
          >
            {MATURITY_LABELS[readiness.maturity_level]}
          </span>
        </div>
        <div className="flex-1 w-full">
          <NexusRadarChart className="h-4 w-4" data={radarData} />
        </div>
      </div>

      {/* Category Breakdown */}
      <SectionTitle className="h-4 w-4"
        icon="📊"
        title="Score por Categoria"
        subtitle="Detalhamento do score em cada área"
      />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {Object.entries(readiness.categories).map(([key, cat]) => (
          <div key={key} className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="flex justify-between items-center">
              <h4 className="text-body-sm font-semibold capitalize">{key}</h4>
              <span className="text-body-sm font-bold text-foreground">
                {cat.score}/{cat.max}
              </span>
            </div>
            <ProgressBar className="h-4 w-4" value={cat.score} max={cat.max} />
            <div className="space-y-1">
              {cat.items.map((item) => (
                <div key={item.label} className="flex items-center gap-2 text-meta">
                  <span>{item.passed ? '✅' : '❌'}</span>
                  <span className={item.passed ? 'text-muted-foreground' : 'text-foreground'}>
                    {item.label}
                  </span>
                  {item.is_blocker && !item.passed && (
                    <span className="text-[hsl(var(--nexus-red))] font-semibold">BLOCKER</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Blockers */}
      {readiness.blockers.length > 0 && (
        <>
          <SectionTitle className="h-4 w-4"
            icon="⛔"
            title="Blockers"
            subtitle="Itens que impedem deploy em produção"
          />
          <div className="rounded-xl border border-[hsl(var(--nexus-red))] bg-[hsl(var(--nexus-red))/0.05] p-4 space-y-2">
            {readiness.blockers.map((b, i) => (
              <p key={i} className="text-body-sm text-[hsl(var(--nexus-red))]">
                {b}
              </p>
            ))}
          </div>
        </>
      )}

      {/* Recommendations */}
      {readiness.recommendations.length > 0 && (
        <>
          <SectionTitle className="h-4 w-4"
            icon="💡"
            title="Recomendações"
            subtitle="Ações sugeridas para melhorar o score"
          />
          <div className="rounded-xl border border-[hsl(var(--nexus-yellow))] bg-[hsl(var(--nexus-yellow))/0.05] p-4 space-y-2">
            {readiness.recommendations.map((r, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-4 p-2 rounded-lg hover:bg-[hsl(var(--nexus-yellow))/0.1] transition-colors group"
              >
                <p className="text-body-sm text-[hsl(var(--nexus-yellow))]">{r.label}</p>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-meta text-[hsl(var(--nexus-yellow))] hover:text-[hsl(var(--nexus-yellow))] hover:bg-[hsl(var(--nexus-yellow))/0.2] opacity-0 group-hover:opacity-100 transition-opacity"
                  onClick={() => setActiveTab(r.tabId)}
                >
                  <ExternalLink className="h-4 w-4" className="h-3 w-3 mr-1" /> Resolver
                </Button>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Lifecycle */}
      <SectionTitle className="h-4 w-4" icon="🔄" title="Ciclo de Vida" subtitle="Estágio atual do agente" />
      <div className="rounded-xl border border-border bg-card p-6">
        <div className="flex flex-wrap gap-2 items-center">
          {LIFECYCLE_STAGES.map((stage, idx) => {
            const isActive = agent.status === stage.id;
            return (
              <div key={stage.id} className="flex items-center gap-1">
                <div
                  className={`px-3 py-1.5 rounded-lg text-meta font-medium transition-all ${
                    isActive ? 'ring-2 ring-offset-1 ring-offset-background' : 'opacity-50'
                  }`}
                  style={{
                    background: isActive ? `${stage.color}20` : 'transparent',
                    color: stage.color,
                    borderColor: stage.color,
                    border: `1px solid ${isActive ? stage.color : 'hsl(var(--border))'}`,
                    ...(isActive ? { boxShadow: `0 0 12px ${stage.color}30` } : {}),
                  }}
                >
                  {stage.label}
                </div>
                {idx < LIFECYCLE_STAGES.length - 1 && (
                  <span className="text-muted-foreground text-meta">→</span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
