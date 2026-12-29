import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Sparkles, Coins, Info, Play, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from '@/components/ui/tooltip';
import { useDebounce } from '@/hooks/use-debounce';
import { useCostEstimate } from '@/hooks/useCostEstimate';
import { QUICK_AGENT_MOCK_INPUTS, type QuickAgentType } from '@/data/quickAgentTemplates';
import type { QuickAgentForm } from '@/lib/validations/quickAgentSchema';
import { detectPromptSections, REQUIRED_PROMPT_SECTIONS } from '@/lib/validations/quickAgentSchema';
import { PROMPT_LIMITS } from '@/lib/validations/promptSanitizer';
import { Input } from '@/components/ui/input';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import {
  montarPedidoTeste,
  motivoIndisponivel,
  lerRespostaTeste,
  lerErroTeste,
  type RespostaTesteAgente,
} from '@/lib/agente/testeRapido';

interface Props {
  form: QuickAgentForm;
}

const COLLAPSED_LINES = 12;
const EXPANDED_LINES = 40;

function summarizePrompt(text: string, maxLines: number) {
  const allLines = text.split('\n');
  // Keep headings + non-empty lines for the preview
  const meaningful = allLines.filter((l, i) => {
    const trimmed = l.trim();
    // keep headings always; keep non-empty; collapse runs of empties
    if (trimmed.startsWith('#')) return true;
    if (trimmed.length === 0) {
      const prev = allLines[i - 1]?.trim() ?? '';
      return prev.length > 0; // keep just one blank between blocks
    }
    return true;
  });
  const preview = meaningful.slice(0, maxLines).join('\n');
  const hidden = Math.max(0, meaningful.length - maxLines);
  return { preview, hidden, totalLines: allLines.length };
}

export function AgentLivePreviewCard({ form }: Props) {
  const debounced = useDebounce(form, 200);
  const [expanded, setExpanded] = useState(false);
  const [pulsing, setPulsing] = useState(false);
  const lastSerialized = useRef('');
  const [mensagemTeste, setMensagemTeste] = useState('');
  const [testando, setTestando] = useState(false);
  const [resultado, setResultado] = useState<RespostaTesteAgente | null>(null);
  const [erroTeste, setErroTeste] = useState<string | null>(null);

  // Pulse when debounced form actually changes
  useEffect(() => {
    const sig = JSON.stringify(debounced);
    if (lastSerialized.current && sig !== lastSerialized.current) {
      setPulsing(true);
      const t = setTimeout(() => setPulsing(false), 600);
      return () => clearTimeout(t);
    }
    lastSerialized.current = sig;
  }, [debounced]);

  const sections = detectPromptSections(debounced.prompt);
  const sectionsCount = Object.values(sections).filter(Boolean).length;
  const sectionsTotal = REQUIRED_PROMPT_SECTIONS.length;
  const charCount = debounced.prompt.length;
  const charDanger = charCount > 0 && charCount < PROMPT_LIMITS.MIN_TOTAL;
  const charWarn = charCount > PROMPT_LIMITS.MAX_TOTAL * 0.9;

  const { preview, hidden, totalLines } = summarizePrompt(
    debounced.prompt,
    expanded ? EXPANDED_LINES : COLLAPSED_LINES,
  );

  const hasPrompt = debounced.prompt.trim().length > 0;

  // Live cost estimate
  const mockInput = QUICK_AGENT_MOCK_INPUTS[debounced.type as QuickAgentType]?.[0]?.input ?? '';
  const cost = useCostEstimate({
    model: debounced.model,
    systemPrompt: debounced.prompt,
    userInput: mockInput,
    maxTokens: 1000,
    toolsCount: 0,
  });
  const dailyExecs = 100;
  // `null` = modelo sem preço em `model_pricing`: a UI mostra "sem preço" em vez
  // de R$ 0,00 (que parecia custo medido).
  const custoConhecido = cost.costUsd !== null && cost.costBrl !== null;
  const dailyUsd = custoConhecido ? (cost.costUsd as number) * dailyExecs : null;
  const dailyBrl = custoConhecido ? (cost.costBrl as number) * dailyExecs : null;
  const inputPct =
    cost.totalTokens > 0 ? Math.round((cost.inputTokens / cost.totalTokens) * 100) : 50;
  const tier: 'low' | 'mid' | 'high' =
    !custoConhecido || (cost.costUsd as number) < 0.01
      ? 'low'
      : (cost.costUsd as number) < 0.05
        ? 'mid'
        : 'high';
  const tierColor =
    tier === 'low'
      ? 'text-nexus-emerald'
      : tier === 'mid'
        ? 'text-nexus-amber'
        : 'text-destructive';
<<<<<<< HEAD

  /* A prévia era só desenho: nenhuma chamada saía, então "testar" não provava
     nada. Este botão roda uma execução real pela function quick-agent-test. */
  const executarTeste = async () => {
    const impedimento = motivoIndisponivel(debounced.prompt, mensagemTeste);
    if (impedimento) {
      setErroTeste(impedimento);
      setResultado(null);
      return;
    }
    setTestando(true);
    setErroTeste(null);
    setResultado(null);
    try {
      const { data, error } = await supabaseExternal.functions.invoke('quick-agent-test', {
        body: montarPedidoTeste(debounced.prompt, mensagemTeste, debounced.model),
      });
      if (error) {
        // A edge devolve {error} no corpo; o cliente só repassa o status.
        const ctx = (error as { context?: Response }).context;
        let corpo: unknown = null;
        try {
          corpo = await ctx?.json();
        } catch {
          corpo = null;
        }
        setErroTeste(corpo ? lerErroTeste(corpo) : error.message);
        return;
      }
      setResultado(lerRespostaTeste(data));
    } catch (e) {
      setErroTeste(e instanceof Error ? e.message : 'Falha ao testar o agente.');
    } finally {
      setTestando(false);
    }
  };

  return (
    <TooltipProvider delayDuration={200}>
      <div className="nexus-card space-y-4">
=======

  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-4 p-5">
>>>>>>> 822493b62 (feat(design): unifica os cartoes de numero das paginas e paineis no MetricCard (E062-E064))
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            <p className="text-meta uppercase tracking-wider text-muted-foreground font-medium">
              Prévia ao vivo
            </p>
          </div>
          <div
            className="flex items-center gap-1.5"
            aria-label={pulsing ? 'Atualizado agora' : 'Sincronizado'}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full transition-colors ${
                pulsing ? 'bg-nexus-amber animate-pulse' : 'bg-nexus-emerald'
              }`}
            />
            <span className="text-meta uppercase tracking-wider text-muted-foreground">
              {pulsing ? 'atualizando' : 'sincronizado'}
            </span>
          </div>
<<<<<<< HEAD
        </div>

        {/* Identity row */}
        <div className="flex items-start gap-3 flex-col sm:flex-row">
          <div className="h-14 w-14 rounded-xl bg-primary/15 flex items-center justify-center text-3xl shrink-0 border border-primary/20">
            {debounced.emoji || '🤖'}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-heading font-semibold text-foreground text-title-sm truncate">
                {debounced.name || 'Sem nome'}
              </p>
              {debounced.type && (
                <Badge variant="secondary" className="text-meta uppercase tracking-wider">
                  {debounced.type}
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-2 text-meta text-muted-foreground font-mono flex-wrap">
              <span>modelo: {debounced.model}</span>
              <span className="opacity-50">·</span>
              <span
                className={
                  sectionsCount === sectionsTotal ? 'text-nexus-emerald' : 'text-nexus-amber'
                }
              >
                {sectionsCount}/{sectionsTotal} seções
              </span>
              <span className="opacity-50">·</span>
              <span
                className={charDanger ? 'text-destructive' : charWarn ? 'text-nexus-amber' : ''}
              >
                {charCount.toLocaleString('pt-BR')} chars
              </span>
            </div>
          </div>
        </div>

        {/* Cost estimate */}
        <div className="space-y-2 pt-3 border-t border-border/50">
          <div className="flex items-center gap-1.5">
            <Coins className="h-3 w-3 text-nexus-amber" />
            <p className="text-meta uppercase tracking-wider text-muted-foreground">
              Custo estimado por execução
            </p>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="ml-auto text-muted-foreground hover:text-foreground transition-colors"
                  aria-label="Sobre a estimativa"
                >
                  <Info className="h-3 w-3" />
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-[260px] text-meta">
                Estimativa com base no prompt atual + input médio de teste do tipo{' '}
                <span className="font-mono">"{debounced.type}"</span>. O custo real varia conforme o
                input do usuário e o tamanho da resposta.
              </TooltipContent>
            </Tooltip>
          </div>

          <div className={`font-mono text-meta ${tierColor}`}>
            ~{cost.totalTokens.toLocaleString('pt-BR')} tokens ·{' '}
            {custoConhecido
              ? `US$ ${(cost.costUsd as number).toFixed(4)} · R$ ${(cost.costBrl as number)
                  .toFixed(2)
                  .replace('.', ',')}`
              : 'sem preço cadastrado'}{' '}
            · ~{(cost.estLatencyMs / 1000).toFixed(1)}s
          </div>

          <div className="flex h-1.5 rounded-full overflow-hidden bg-secondary/40" aria-hidden>
            <div className="bg-primary/70" style={{ width: `${inputPct}%` }} />
            <div className="bg-nexus-amber/70" style={{ width: `${100 - inputPct}%` }} />
          </div>
          <div className="flex justify-between text-meta font-mono text-muted-foreground">
            <span>entrada {cost.inputTokens.toLocaleString('pt-BR')}</span>
            <span>saída {cost.outputTokens.toLocaleString('pt-BR')}</span>
          </div>

          <p className="text-meta text-muted-foreground pt-1.5 border-t border-border/30">
            Em {dailyExecs} execuções/dia:{' '}
            {dailyUsd === null || dailyBrl === null ? (
              <span className="font-mono text-muted-foreground">sem preço cadastrado</span>
            ) : (
              <>
                <span className="font-mono text-foreground/80">US$ {dailyUsd.toFixed(2)}</span>
                {' · '}
                <span className="font-mono text-foreground/80">
                  R$ {dailyBrl.toFixed(2).replace('.', ',')}/dia
                </span>
              </>
            )}
          </p>
        </div>

        <div className="space-y-1">
          <p className="text-meta uppercase tracking-wider text-muted-foreground">Missão</p>
          <p className="text-meta text-foreground/90 line-clamp-2">
            {debounced.mission || (
              <span className="text-muted-foreground italic">Sem missão definida</span>
            )}
          </p>
        </div>

        {/* Prompt summary */}
        <div className="space-y-2 pt-2 border-t border-border/50">
          <div className="flex items-center justify-between gap-2">
            <p className="text-meta uppercase tracking-wider text-muted-foreground">
              Resumo do system prompt
            </p>
            {hasPrompt && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setExpanded((v) => !v)}
                className="h-6 px-2 text-meta gap-1"
                aria-expanded={expanded}
              >
                {expanded ? (
                  <>
                    <ChevronUp className="h-3 w-3" /> Ver menos
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3 w-3" /> Ver mais
                  </>
                )}
              </Button>
            )}
          </div>

          {hasPrompt ? (
            <div className="relative">
              <pre
                className={`bg-secondary/30 rounded-lg p-3 text-meta leading-relaxed font-mono text-foreground/85 overflow-hidden whitespace-pre-wrap break-words ${
                  expanded ? 'max-h-[480px] overflow-y-auto' : 'max-h-[280px]'
                }`}
              >
                {preview}
              </pre>
              {!expanded && hidden > 0 && (
                <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t from-card to-transparent rounded-b-lg" />
              )}
              {hidden > 0 && (
                <p className="text-meta text-muted-foreground mt-1.5 font-mono">
                  +{hidden} {hidden === 1 ? 'linha oculta' : 'linhas ocultas'} · {totalLines} no
                  total
                </p>
              )}
            </div>
          ) : (
            <p className="text-meta text-muted-foreground italic py-3">
              Comece a escrever o prompt para ver a prévia aqui.
            </p>
          )}
        </div>

        {/* Execução de teste */}
        <div className="space-y-2 pt-2 border-t border-border/50">
          <p className="text-meta uppercase tracking-wider text-muted-foreground">
            Testar com uma mensagem
          </p>
          <div className="flex gap-2">
            <Input
              value={mensagemTeste}
              onChange={(e) => setMensagemTeste(e.target.value)}
              placeholder="Ex.: Quero um brinde para 200 pessoas"
              aria-label="Mensagem de teste"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !testando) executarTeste();
              }}
              className="text-body-sm"
            />
            <Button
              type="button"
              size="sm"
              onClick={executarTeste}
              disabled={testando}
              aria-label="Executar teste real do agente"
            >
              {testando ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span className="ml-1">Testar</span>
            </Button>
          </div>

          {erroTeste && (
            <p role="alert" className="text-meta text-destructive">
              {erroTeste}
            </p>
          )}

          {resultado && (
            <div className="rounded-lg bg-secondary/30 p-3 space-y-1">
              <p className="text-meta text-foreground/90 whitespace-pre-wrap break-words">
                {resultado.texto || 'O agente não devolveu texto.'}
              </p>
              <p className="text-meta font-mono text-muted-foreground">
                {resultado.modeloUsado ?? debounced.model}
                {resultado.latenciaMs !== null ? ` · ${resultado.latenciaMs} ms` : ''}
                {resultado.tokens !== null ? ` · ${resultado.tokens} tokens` : ''}
                {resultado.custoUsd !== null
                  ? ` · US$ ${resultado.custoUsd.toFixed(4)}`
                  : ' · custo não informado'}
              </p>
            </div>
          )}
        </div>
=======
        </div>

        {/* Identity row */}
        <div className="flex items-start gap-3 flex-col sm:flex-row">
          <div className="h-14 w-14 rounded-xl bg-primary/15 flex items-center justify-center text-3xl shrink-0 border border-primary/20">
            {debounced.emoji || '🤖'}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-heading font-semibold text-foreground text-title-sm truncate">
                {debounced.name || 'Sem nome'}
              </p>
              {debounced.type && (
                <Badge variant="secondary" className="text-meta uppercase tracking-wider">
                  {debounced.type}
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-2 text-meta text-muted-foreground font-mono flex-wrap">
              <span>modelo: {debounced.model}</span>
              <span className="opacity-50">·</span>
              <span
                className={
                  sectionsCount === sectionsTotal ? 'text-nexus-emerald' : 'text-nexus-amber'
                }
              >
                {sectionsCount}/{sectionsTotal} seções
              </span>
              <span className="opacity-50">·</span>
              <span
                className={charDanger ? 'text-destructive' : charWarn ? 'text-nexus-amber' : ''}
              >
                {charCount.toLocaleString('pt-BR')} chars
              </span>
            </div>
          </div>
        </div>

        {/* Cost estimate */}
        <div className="space-y-2 pt-3 border-t border-border/50">
          <div className="flex items-center gap-1.5">
            <Coins className="h-3 w-3 text-nexus-amber" />
            <p className="text-meta uppercase tracking-wider text-muted-foreground">
              Custo estimado por execução
            </p>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="ml-auto text-muted-foreground hover:text-foreground transition-colors"
                  aria-label="Sobre a estimativa"
                >
                  <Info className="h-3 w-3" />
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-[260px] text-meta">
                Estimativa com base no prompt atual + input médio de teste do tipo{' '}
                <span className="font-mono">"{debounced.type}"</span>. O custo real varia conforme o
                input do usuário e o tamanho da resposta.
              </TooltipContent>
            </Tooltip>
          </div>

          <div className={`font-mono text-meta ${tierColor}`}>
            ~{cost.totalTokens.toLocaleString('pt-BR')} tokens ·{' '}
            {custoConhecido
              ? `US$ ${(cost.costUsd as number).toFixed(4)} · R$ ${(cost.costBrl as number)
                  .toFixed(2)
                  .replace('.', ',')}`
              : 'sem preço cadastrado'}{' '}
            · ~{(cost.estLatencyMs / 1000).toFixed(1)}s
          </div>

          <div className="flex h-1.5 rounded-full overflow-hidden bg-secondary/40" aria-hidden>
            <div className="bg-primary/70" style={{ width: `${inputPct}%` }} />
            <div className="bg-nexus-amber/70" style={{ width: `${100 - inputPct}%` }} />
          </div>
          <div className="flex justify-between text-meta font-mono text-muted-foreground">
            <span>entrada {cost.inputTokens.toLocaleString('pt-BR')}</span>
            <span>saída {cost.outputTokens.toLocaleString('pt-BR')}</span>
          </div>

          <p className="text-meta text-muted-foreground pt-1.5 border-t border-border/30">
            Em {dailyExecs} execuções/dia:{' '}
            {dailyUsd === null || dailyBrl === null ? (
              <span className="font-mono text-muted-foreground">sem preço cadastrado</span>
            ) : (
              <>
                <span className="font-mono text-foreground/80">US$ {dailyUsd.toFixed(2)}</span>
                {' · '}
                <span className="font-mono text-foreground/80">
                  R$ {dailyBrl.toFixed(2).replace('.', ',')}/dia
                </span>
              </>
            )}
          </p>
        </div>

        <div className="space-y-1">
          <p className="text-meta uppercase tracking-wider text-muted-foreground">Missão</p>
          <p className="text-meta text-foreground/90 line-clamp-2">
            {debounced.mission || (
              <span className="text-muted-foreground italic">Sem missão definida</span>
            )}
          </p>
        </div>

        {/* Prompt summary */}
        <div className="space-y-2 pt-2 border-t border-border/50">
          <div className="flex items-center justify-between gap-2">
            <p className="text-meta uppercase tracking-wider text-muted-foreground">
              Resumo do system prompt
            </p>
            {hasPrompt && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setExpanded((v) => !v)}
                className="h-6 px-2 text-meta gap-1"
                aria-expanded={expanded}
              >
                {expanded ? (
                  <>
                    <ChevronUp className="h-3 w-3" /> Ver menos
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3 w-3" /> Ver mais
                  </>
                )}
              </Button>
            )}
          </div>

          {hasPrompt ? (
            <div className="relative">
              <pre
                className={`bg-secondary/30 rounded-lg p-3 text-meta leading-relaxed font-mono text-foreground/85 overflow-hidden whitespace-pre-wrap break-words ${
                  expanded ? 'max-h-[480px] overflow-y-auto' : 'max-h-[280px]'
                }`}
              >
                {preview}
              </pre>
              {!expanded && hidden > 0 && (
                <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t from-card to-transparent rounded-b-lg" />
              )}
              {hidden > 0 && (
                <p className="text-meta text-muted-foreground mt-1.5 font-mono">
                  +{hidden} {hidden === 1 ? 'linha oculta' : 'linhas ocultas'} · {totalLines} no
                  total
                </p>
              )}
            </div>
          ) : (
            <p className="text-meta text-muted-foreground italic py-3">
              Comece a escrever o prompt para ver a prévia aqui.
            </p>
          )}
        </div>
>>>>>>> 822493b62 (feat(design): unifica os cartoes de numero das paginas e paineis no MetricCard (E062-E064))
      </div>
    </TooltipProvider>
  );
}
