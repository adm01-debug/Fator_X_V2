import { useMemo, useState, useRef, useCallback, useEffect } from 'react';
import {
  ArrowRight,
  Plus,
  Minus,
  Pencil,
  MessageSquare,
  Wrench,
  Cpu,
  CheckCircle2,
  Filter,
  ShieldAlert,
  AlertTriangle,
  Info,
  ShieldCheck,
  Flame,
  Pin,
  PinOff,
  ArrowDownUp,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { AgentVersion } from '@/services/agentsService';
import { computeRestoreDiff, type FieldChange, type RiskLevel } from './restoreDiffHelpers';
import { RiskExplainPopover } from './RiskExplainPopover';
import { DiffViewer } from '@/components/shared/DiffViewer';

interface Props {
  current: AgentVersion | null | undefined;
  source: AgentVersion;
  options: { copyPrompt: boolean; copyTools: boolean; copyModel: boolean };
}

const GROUP_META: Record<
  FieldChange['group'],
  { label: string; icon: typeof MessageSquare; tone: string }
> = {
  prompt: { label: 'Prompt', icon: MessageSquare, tone: 'text-primary' },
  tools: { label: 'Ferramentas', icon: Wrench, tone: 'text-nexus-amber' },
  model: { label: 'Modelo & parâmetros', icon: Cpu, tone: 'text-nexus-emerald' },
};

const KIND_META: Record<FieldChange['kind'], { icon: typeof Plus; tone: string; label: string }> = {
  added: {
    icon: Plus,
    tone: 'text-nexus-emerald bg-nexus-emerald/10 border-nexus-emerald/30',
    label: 'Adicionado',
  },
  removed: {
    icon: Minus,
    tone: 'text-destructive bg-destructive/10 border-destructive/30',
    label: 'Removido',
  },
  modified: {
    icon: Pencil,
    tone: 'text-primary bg-primary/10 border-primary/30',
    label: 'Alterado',
  },
};

// Metadados por nível de risco — usados no filtro e no badge de cada item.
// Ordem importa: 'critical' primeiro nos toggles para hierarquia visual.
const RISK_META: Record<
  RiskLevel,
  { label: string; tone: string; chipTone: string; icon: typeof ShieldAlert }
> = {
  critical: {
    label: 'Crítico',
    tone: 'text-destructive',
    chipTone: 'bg-destructive/15 text-destructive border-destructive/40',
    icon: ShieldAlert,
  },
  high: {
    label: 'Alto',
    tone: 'text-nexus-amber',
    chipTone: 'bg-nexus-amber/15 text-nexus-amber border-nexus-amber/40',
    icon: AlertTriangle,
  },
  medium: {
    label: 'Médio',
    tone: 'text-primary',
    chipTone: 'bg-primary/15 text-primary border-primary/40',
    icon: Info,
  },
  low: {
    label: 'Baixo',
    tone: 'text-muted-foreground',
    chipTone: 'bg-muted text-muted-foreground border-border/60',
    icon: ShieldCheck,
  },
};

const RISK_ORDER: RiskLevel[] = ['critical', 'high', 'medium', 'low'];

// Presets do filtro: "Só alto risco" é o pedido principal; "Tudo" e "Só crítico"
// cobrem os extremos. Usuários ainda podem alternar individualmente cada nível.
type RiskPreset = 'all' | 'high_critical' | 'critical_only' | 'medium_low' | 'custom';

const PRESET_SETS: Record<Exclude<RiskPreset, 'custom'>, Set<RiskLevel>> = {
  all: new Set(['critical', 'high', 'medium', 'low']),
  high_critical: new Set(['critical', 'high']),
  critical_only: new Set(['critical']),
  medium_low: new Set(['medium', 'low']),
};

// Ordenação dos chips de destaque. "impact" = ordem padrão (impacto desc).
// "type" = agrupa por tipo (modelo → tools removidas → prompt → demais).
// A escolha é persistida em localStorage para manter consistência entre sessões.
type HighlightSort = 'impact' | 'type';
const SORT_STORAGE_KEY = 'restore-diff:highlight-sort';
const SORT_PINNED_KEY = 'restore-diff:highlight-sort-pinned';

const TYPE_ORDER: Record<string, number> = {
  Modelo: 0,
  'Tool removida': 1,
  'Prompt grande': 2,
};

function loadHighlightSort(): HighlightSort {
  if (typeof window === 'undefined') return 'impact';
  const v = window.localStorage.getItem(SORT_STORAGE_KEY);
  return v === 'type' || v === 'impact' ? v : 'impact';
}

function loadHighlightPinned(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(SORT_PINNED_KEY) === '1';
}

function setsEqual(a: Set<RiskLevel>, b: Set<RiskLevel>): boolean {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}

function detectPreset(active: Set<RiskLevel>): RiskPreset {
  for (const key of Object.keys(PRESET_SETS) as Array<Exclude<RiskPreset, 'custom'>>) {
    if (setsEqual(active, PRESET_SETS[key])) return key;
  }
  return 'custom';
}

function preview(v: unknown, max = 70): string {
  if (v === null || v === undefined || v === '') return '—';
  if (Array.isArray(v)) {
    if (v.length === 0) return '[ ]';
    return `[${v.slice(0, 4).map(String).join(', ')}${v.length > 4 ? `, +${v.length - 4}` : ''}]`;
  }
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > max ? s.slice(0, max) + '…' : s;
}

export function RestoreDiffPreview({ current, source, options }: Props) {
  const diff = useMemo(
    () => computeRestoreDiff(current, source, options),
    [current, source, options],
  );

  // Track expanded state for prompt diffs
  const [expandedPrompts, setExpandedPrompts] = useState<Set<string>>(new Set());

  const togglePromptExpand = (field: string) => {
    setExpandedPrompts((prev) => {
      const next = new Set(prev);
      if (next.has(field)) next.delete(field);
      else next.add(field);
      return next;
    });
  };

  // Default: mostrar tudo. Usuário pode focar em alto/crítico para revisar
  // riscos primeiro, ou inverter para auditar mudanças cosméticas (médio/baixo).
  const [activeRisks, setActiveRisks] = useState<Set<RiskLevel>>(() => new Set(RISK_ORDER));

  // Contagem por nível ANTES do filtro — usada nos toggles para mostrar
  // quantos itens existem em cada bucket (ex.: "Crítico (2)").
  const riskCounts = useMemo(() => {
    const counts: Record<RiskLevel, number> = { critical: 0, high: 0, medium: 0, low: 0 };
    diff.changes.forEach((c) => {
      counts[c.risk] += 1;
    });
    return counts;
  }, [diff.changes]);

  const filteredChanges = useMemo(
    () => diff.changes.filter((c) => activeRisks.has(c.risk)),
    [diff.changes, activeRisks],
  );

  const grouped = useMemo(() => {
    const map = new Map<FieldChange['group'], FieldChange[]>();
    filteredChanges.forEach((c) => {
      if (!map.has(c.group)) map.set(c.group, []);
      map.get(c.group)!.push(c);
    });
    return map;
  }, [filteredChanges]);

  const currentPreset = detectPreset(activeRisks);
  const hiddenCount = diff.changes.length - filteredChanges.length;

  const applyPreset = (preset: Exclude<RiskPreset, 'custom'>) => {
    setActiveRisks(new Set(PRESET_SETS[preset]));
  };

  const toggleRisk = (level: RiskLevel) => {
    setActiveRisks((prev) => {
      const next = new Set(prev);
      if (next.has(level)) next.delete(level);
      else next.add(level);
      // Garante que sempre haja pelo menos um nível ativo — caso contrário
      // o painel ficaria sem sinal e o usuário precisaria adivinhar como voltar.
      if (next.size === 0) return prev;
      return next;
    });
  };

  // ── Navegação por marcadores fixos ────────────────────────────
  // Cada change recebe um id estável + ref. Os "highlights" são os itens
  // mais críticos para revisar antes do rollback, escolhidos por heurística
  // de impacto operacional (não apenas score numérico):
  //   1. Troca de modelo (sempre, se houver)
  //   2. Cada tool removida (perda de capability)
  //   3. Mudanças grandes no prompt (ratio ≥ 25% → impact ≥ 65)
  //   4. Demais mudanças com risco crítico/alto
  // Ordenados por impacto desc para que o usuário ataque o pior primeiro.
  const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeMarker, setActiveMarker] = useState<string | null>(null);

  // Ordenação dos chips de destaque, persistida em localStorage. Quando "pinned",
  // a ordem fica travada e não muda mesmo se o usuário alternar — útil para
  // manter referência visual consistente ao comparar várias versões em sequência.
  const [highlightSort, setHighlightSort] = useState<HighlightSort>(() => loadHighlightSort());
  const [highlightPinned, setHighlightPinned] = useState<boolean>(() => loadHighlightPinned());

  useEffect(() => {
    try {
      window.localStorage.setItem(SORT_STORAGE_KEY, highlightSort);
    } catch {
      /* ignore quota */
    }
  }, [highlightSort]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SORT_PINNED_KEY, highlightPinned ? '1' : '0');
    } catch {
      /* ignore quota */
    }
  }, [highlightPinned]);

  const changeId = (c: FieldChange) => `change-${c.group}-${c.field}`;

  const highlights = useMemo(() => {
    type Marker = {
      id: string;
      label: string;
      sublabel: string;
      impact: number;
      tone: string;
      icon: typeof Flame;
    };
    const markers: Marker[] = [];
    const seen = new Set<string>();

    for (const c of filteredChanges) {
      const id = changeId(c);
      // Troca de modelo — sempre marca, é o gatilho mais visível de comportamento.
      if (c.field === 'model') {
        markers.push({
          id,
          label: 'Modelo',
          sublabel: `${String(c.before).slice(0, 12)} → ${String(c.after).slice(0, 12)}`,
          impact: c.impact,
          tone: 'border-nexus-emerald/50 text-nexus-emerald bg-nexus-emerald/10',
          icon: Cpu,
        });
        seen.add(id);
        continue;
      }
      // Tool removida — uma marcação por tool, pois cada uma é uma capability perdida.
      if (c.field === 'tools' && diff.toolsRemoved.length > 0) {
        for (const tool of diff.toolsRemoved) {
          const tid = `change-tools-removed-${tool}`;
          markers.push({
            id,
            label: 'Tool removida',
            sublabel: tool,
            impact: c.impact,
            tone: 'border-destructive/50 text-destructive bg-destructive/10',
            icon: Wrench,
          });
          seen.add(tid);
        }
        seen.add(id);
        continue;
      }
      // Prompt grande — só sinaliza se impacto ≥ 60 (corresponde a ratio ≥ 25%).
      if (c.group === 'prompt' && c.impact >= 60) {
        markers.push({
          id,
          label: 'Prompt grande',
          sublabel: c.reason,
          impact: c.impact,
          tone: 'border-primary/50 text-primary bg-primary/10',
          icon: MessageSquare,
        });
        seen.add(id);
        continue;
      }
      // Restante: só inclui itens crítico/alto que sobraram.
      if ((c.risk === 'critical' || c.risk === 'high') && !seen.has(id)) {
        const meta = RISK_META[c.risk];
        markers.push({
          id,
          label: c.label,
          sublabel: c.reason,
          impact: c.impact,
          tone: meta.chipTone,
          icon: meta.icon,
        });
        seen.add(id);
      }
    }
    // Aplica a ordenação escolhida pelo usuário. Quando "pinned", mantemos
    // exatamente a ordem definida pelo modo selecionado — sem reordenar
    // dinamicamente caso o conjunto mude (mantém memória muscular do usuário).
    if (highlightSort === 'type') {
      return markers.sort((a, b) => {
        const ta = TYPE_ORDER[a.label] ?? 99;
        const tb = TYPE_ORDER[b.label] ?? 99;
        if (ta !== tb) return ta - tb;
        return b.impact - a.impact;
      });
    }
    return markers.sort((a, b) => b.impact - a.impact);
  }, [filteredChanges, diff.toolsRemoved, highlightSort]);

  const scrollToChange = useCallback((id: string) => {
    const el = itemRefs.current.get(id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setActiveMarker(id);
    // Flash visual breve — o highlight some sozinho após 1.6s para não poluir.
    window.setTimeout(() => setActiveMarker((curr) => (curr === id ? null : curr)), 1600);
  }, []);

  const registerItemRef = (id: string) => (el: HTMLLIElement | null) => {
    if (el) itemRefs.current.set(id, el);
    else itemRefs.current.delete(id);
  };

  if (diff.changes.length === 0) {
    return (
      <div className="rounded-lg border border-nexus-emerald/30 bg-nexus-emerald/5 p-3 flex items-center gap-2.5">
        <CheckCircle2 className="h-4 w-4 text-nexus-emerald shrink-0" aria-hidden="true" />
        <div>
          <p className="text-meta font-semibold text-nexus-emerald">Nenhuma alteração efetiva</p>
          <p className="text-meta text-muted-foreground">
            A versão de origem é idêntica à atual nos campos selecionados.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border/60 bg-card/40 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 bg-secondary/40 border-b border-border/50">
        <p className="text-meta font-semibold text-foreground">
          {filteredChanges.length === diff.changes.length ? (
            <>
              {diff.changes.length} alteraç{diff.changes.length === 1 ? 'ão' : 'ões'} a aplicar
            </>
          ) : (
            <>
              {filteredChanges.length} de {diff.changes.length} alteraç
              {diff.changes.length === 1 ? 'ão' : 'ões'}
            </>
          )}
        </p>
        <div className="flex items-center gap-1.5 text-meta">
          {diff.toolsAdded.length > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-nexus-emerald/10 text-nexus-emerald font-mono">
              +{diff.toolsAdded.length} tool
            </span>
          )}
          {diff.toolsRemoved.length > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-destructive/10 text-destructive font-mono">
              −{diff.toolsRemoved.length} tool
            </span>
          )}
          {diff.promptDeltaChars !== 0 && (
            <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-mono">
              {diff.promptDeltaChars > 0 ? '+' : ''}
              {diff.promptDeltaChars} chars
            </span>
          )}
        </div>
      </div>

      {/* Filtro de risco — presets rápidos + toggles individuais por nível.
          Permite focar em alto/crítico (revisão de risco) ou inverter para
          médio/baixo (auditar mudanças cosméticas). */}
      <div className="px-3 py-2 bg-background/40 border-b border-border/50 space-y-1.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Filter className="h-3 w-3 text-muted-foreground shrink-0" aria-hidden="true" />
          <span className="text-meta uppercase tracking-wider text-muted-foreground font-semibold mr-1">
            Filtrar por risco
          </span>
          {(['high_critical', 'critical_only', 'medium_low', 'all'] as const).map((preset) => {
            const labels: Record<typeof preset, string> = {
              high_critical: 'Alto + Crítico',
              critical_only: 'Só crítico',
              medium_low: 'Médio + Baixo',
              all: 'Tudo',
            } as const;
            const active = currentPreset === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`px-1.5 py-0.5 rounded text-meta font-medium border transition-colors ${
                  active
                    ? 'bg-primary/15 text-primary border-primary/40'
                    : 'bg-transparent text-muted-foreground border-border/50 hover:bg-muted/40 hover:text-foreground'
                }`}
                aria-pressed={active}
              >
                {labels[preset]}
              </button>
            );
          })}
          {currentPreset === 'custom' && (
            <span className="px-1.5 py-0.5 rounded text-meta font-medium border bg-primary/10 text-primary border-primary/30">
              Personalizado
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 flex-wrap">
          {RISK_ORDER.map((level) => {
            const meta = RISK_META[level];
            const RiskIcon = meta.icon;
            const active = activeRisks.has(level);
            const count = riskCounts[level];
            const disabled = count === 0;
            return (
              <button
                key={level}
                type="button"
                onClick={() => toggleRisk(level)}
                disabled={disabled}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-meta font-mono transition-colors ${
                  disabled
                    ? 'opacity-40 cursor-not-allowed border-border/40 text-muted-foreground'
                    : active
                      ? meta.chipTone
                      : 'border-border/50 text-muted-foreground hover:bg-muted/40'
                }`}
                aria-pressed={active}
                title={
                  disabled
                    ? `Nenhuma mudança ${meta.label.toLowerCase()}`
                    : `${active ? 'Esconder' : 'Mostrar'} ${meta.label.toLowerCase()}`
                }
              >
                <RiskIcon className="h-2.5 w-2.5" aria-hidden="true" />
                {meta.label}
                <span className="opacity-70">({count})</span>
              </button>
            );
          })}
          {hiddenCount > 0 && (
            <span className="ml-auto text-meta text-muted-foreground italic">
              {hiddenCount} oculta{hiddenCount === 1 ? '' : 's'} pelo filtro
            </span>
          )}
        </div>
      </div>

      {/* Marcadores de navegação fixos — chips ordenados por impacto que
          rolam até o item correspondente. Ficam fora do container scrollável,
          então permanecem visíveis enquanto a lista é rolada. */}
      {highlights.length > 0 && (
        <div className="px-3 py-2 bg-card/60 border-b border-border/50">
          <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
            <Flame className="h-3 w-3 text-nexus-amber shrink-0" aria-hidden="true" />
            <span className="text-meta uppercase tracking-wider text-muted-foreground font-semibold">
              Pular para destaque
            </span>
            <span className="text-meta text-muted-foreground">({highlights.length})</span>

            {/* Controles de ordenação dos chips — preferência salva em localStorage
                para manter a mesma ordem entre sessões de comparação. O "pin"
                comunica que a ordem está travada (ícone muda para Pin sólido). */}
            <div className="ml-auto flex items-center gap-1">
              <ArrowDownUp className="h-2.5 w-2.5 text-muted-foreground" aria-hidden="true" />
              {(['impact', 'type'] as const).map((mode) => {
                const active = highlightSort === mode;
                const label = mode === 'impact' ? 'Impacto' : 'Tipo';
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setHighlightSort(mode)}
                    className={`px-1.5 py-0.5 rounded text-meta font-medium border transition-colors ${
                      active
                        ? 'bg-primary/15 text-primary border-primary/40'
                        : 'bg-transparent text-muted-foreground border-border/50 hover:bg-muted/40 hover:text-foreground'
                    }`}
                    aria-pressed={active}
                    title={`Ordenar por ${label.toLowerCase()}`}
                  >
                    {label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setHighlightPinned((v) => !v)}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-meta font-medium transition-colors ${
                  highlightPinned
                    ? 'bg-nexus-amber/15 text-nexus-amber border-nexus-amber/40'
                    : 'bg-transparent text-muted-foreground border-border/50 hover:bg-muted/40 hover:text-foreground'
                }`}
                aria-pressed={highlightPinned}
                title={
                  highlightPinned
                    ? 'Ordem fixada — preferência salva entre sessões'
                    : 'Fixar ordem atual — salva preferência entre sessões'
                }
              >
                {highlightPinned ? (
                  <>
                    <Pin className="h-2.5 w-2.5" aria-hidden="true" />
                    Fixado
                  </>
                ) : (
                  <>
                    <PinOff className="h-2.5 w-2.5" aria-hidden="true" />
                    Fixar
                  </>
                )}
              </button>
            </div>
          </div>
          <div className="flex items-center gap-1 flex-wrap">
            {highlights.map((h, idx) => {
              const HIcon = h.icon;
              return (
                <button
                  key={`${h.id}-${idx}`}
                  type="button"
                  onClick={() => scrollToChange(h.id)}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-meta font-medium transition-all hover:scale-[1.03] ${h.tone}`}
                  title={`${h.label} — ${h.sublabel} (impacto ${h.impact}/100)`}
                >
                  <span className="font-mono opacity-60">{idx + 1}.</span>
                  <HIcon className="h-2.5 w-2.5" aria-hidden="true" />
                  <span className="font-semibold">{h.label}</span>
                  <span className="opacity-70 max-w-[120px] truncate">{h.sublabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div ref={scrollRef} className="max-h-[280px] overflow-y-auto divide-y divide-border/30">
        {filteredChanges.length === 0 && (
          <div className="p-4 flex items-center justify-center gap-2 text-meta text-muted-foreground">
            <Filter className="h-3 w-3" aria-hidden="true" />
            Todas as mudanças foram filtradas. Ajuste os níveis de risco acima.
          </div>
        )}
        {Array.from(grouped.entries()).map(([group, items]) => {
          const meta = GROUP_META[group];
          const GroupIcon = meta.icon;
          return (
            <div key={group} className="p-3 space-y-2">
              <div className="flex items-center gap-1.5">
                <GroupIcon className={`h-3.5 w-3.5 ${meta.tone}`} aria-hidden="true" />
                <span className="text-meta font-semibold uppercase tracking-wider text-foreground">
                  {meta.label}
                </span>
                <span className="text-meta text-muted-foreground">({items.length})</span>
              </div>

              <ul className="space-y-1.5">
                {items.map((c) => {
                  const kindMeta = KIND_META[c.kind];
                  const KindIcon = kindMeta.icon;
                  const riskMeta = RISK_META[c.risk];
                  const RiskIcon = riskMeta.icon;
                  const riskBadge = (
                    <span className="inline-flex items-center gap-1">
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-meta font-mono ${riskMeta.chipTone}`}
                        title={`Risco ${riskMeta.label.toLowerCase()} — ${c.reason} (impacto ${c.impact}/100)`}
                      >
                        <RiskIcon className="h-2.5 w-2.5" aria-hidden="true" />
                        {riskMeta.label}
                      </span>
                      {/* "Por que esse risco?" — popover detalhando os critérios
                          que somaram para o score, tornando o cálculo auditável. */}
                      <RiskExplainPopover
                        riskLabel={riskMeta.label}
                        riskTone={riskMeta.chipTone}
                        level={c.risk}
                        impact={c.impact}
                        criteria={c.criteria}
                        reason={c.reason}
                      />
                    </span>
                  );
                  // Para ferramentas, mostrar lista detalhada de adições/remoções
                  if (c.field === 'tools') {
                    return (
                      <li
                        key={c.field}
                        ref={registerItemRef(changeId(c))}
                        id={changeId(c)}
                        className={`rounded-md border bg-background/50 p-2 text-meta space-y-1.5 transition-all duration-300 scroll-mt-2 ${
                          activeMarker === changeId(c)
                            ? 'border-nexus-amber ring-2 ring-nexus-amber/40 bg-nexus-amber/5'
                            : 'border-border/40'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-meta font-mono ${kindMeta.tone}`}
                          >
                            <KindIcon className="h-2.5 w-2.5" aria-hidden="true" />
                            {kindMeta.label}
                          </span>
                          {riskBadge}
                          <span className="font-medium text-foreground">{c.label}</span>
                        </div>
                        {diff.toolsAdded.length > 0 && (
                          <p className="text-nexus-emerald font-mono text-meta">
                            + {diff.toolsAdded.join(', ')}
                          </p>
                        )}
                        {diff.toolsRemoved.length > 0 && (
                          <p className="text-destructive font-mono text-meta">
                            − {diff.toolsRemoved.join(', ')}
                          </p>
                        )}
                      </li>
                    );
                  }
                  const isPrompt = c.group === 'prompt';
                  const isExpanded = expandedPrompts.has(c.field);

                  return (
                    <li
                      key={c.field}
                      ref={registerItemRef(changeId(c))}
                      id={changeId(c)}
                      className={`rounded-md border bg-background/50 p-2 text-meta transition-all duration-300 scroll-mt-2 ${
                        activeMarker === changeId(c)
                          ? 'border-nexus-amber ring-2 ring-nexus-amber/40 bg-nexus-amber/5'
                          : 'border-border/40'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-meta font-mono ${kindMeta.tone}`}
                        >
                          <KindIcon className="h-2.5 w-2.5" aria-hidden="true" />
                          {kindMeta.label}
                        </span>
                        {riskBadge}
                        <span className="font-medium text-foreground">{c.label}</span>

                        {isPrompt && (
                          <button
                            type="button"
                            onClick={() => togglePromptExpand(c.field)}
                            className="ml-auto flex items-center gap-1 text-meta text-primary hover:underline font-medium"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="h-2.5 w-2.5" /> Esconder diff
                              </>
                            ) : (
                              <>
                                <ChevronDown className="h-2.5 w-2.5" /> Ver diff visual
                              </>
                            )}
                          </button>
                        )}
                      </div>

                      {isPrompt && isExpanded ? (
                        <div className="mt-2 space-y-2">
                          <p className="text-meta text-muted-foreground uppercase font-semibold tracking-tighter">
                            Comparação visual de palavras:
                          </p>
                          <DiffViewer
                            oldText={String(c.before || '')}
                            newText={String(c.after || '')}
                          />
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 font-mono text-meta text-muted-foreground">
                          <span
                            className="line-through opacity-70 truncate max-w-[40%]"
                            title={String(c.before)}
                          >
                            {preview(c.before)}
                          </span>
                          <ArrowRight className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                          <span
                            className="text-foreground truncate max-w-[55%]"
                            title={String(c.after)}
                          >
                            {preview(c.after)}
                          </span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}

        {diff.unchangedGroups.length > 0 && filteredChanges.length > 0 && (
          <div className="px-3 py-2 bg-secondary/20">
            <p className="text-meta text-muted-foreground">
              <CheckCircle2
                className="h-2.5 w-2.5 inline-block mr-1 text-nexus-emerald"
                aria-hidden="true"
              />
              Sem mudanças em:{' '}
              {diff.unchangedGroups.map((g) => GROUP_META[g].label.toLowerCase()).join(', ')}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
