import { useEffect, useMemo, useState } from 'react';
import {
  Loader2,
  Play,
  Copy,
  RotateCw,
  Zap,
  Wallet,
  Hash,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { useCostEstimate } from '@/hooks/useCostEstimate';
import { getModelPrice, USD_TO_BRL, costFromTokens } from '@/lib/llmPricing';
import { quickPromptSchema, type QuickAgentForm } from '@/lib/validations/quickAgentSchema';
import { QUICK_AGENT_MOCK_INPUTS, type QuickAgentType } from '@/data/quickAgentTemplates';
import { cn } from '@/lib/utils';
import { getSkillsByIds } from '@/services/skillsRegistryService';

interface Props {
  form: QuickAgentForm;
  /** IDs das skills selecionadas no wizard — injetadas no prompt de teste. */
  skillIds?: string[];
}

interface TestResult {
  response: string;
  latency_ms: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  model_used: string;
  cost_usd: number | null;
  cost_brl: number | null;
  /** O gateway não tinha preço para o modelo: valor estimado pelo catálogo. */
  cost_estimated?: boolean;
  /** Quantas skills foram efetivamente enviadas para injeção no prompt. */
  skills_injected: number;
}

function formatBrl(brl: number | null): string {
  if (brl === null || !Number.isFinite(brl)) return 'sem preço';
  if (brl < 0.01) return 'R$ <0,01';
  return `R$ ${brl.toFixed(brl < 1 ? 4 : 2).replace('.', ',')}`;
}
function formatUsd(usd: number | null): string {
  if (usd === null || !Number.isFinite(usd)) return 'sem preço cadastrado';
  if (usd < 0.0001) return '$<0,0001';
  return `$${usd.toFixed(usd < 0.01 ? 5 : 4)}`;
}
function formatLatency(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export function QuickAgentTestPanel({ form, skillIds = [] }: Props) {
  const type = form.type as QuickAgentType;
  const mocks = QUICK_AGENT_MOCK_INPUTS[type] ?? [{ label: 'Mensagem', input: 'Olá!' }];

  const [userInput, setUserInput] = useState<string>(mocks[0]?.input ?? '');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Reset textarea when type changes (different mocks).
  useEffect(() => {
    setUserInput(mocks[0]?.input ?? '');
    setResult(null);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  const promptValidation = useMemo(
    () => quickPromptSchema.safeParse({ prompt: form.prompt }),
    [form.prompt],
  );
  const promptValid = promptValidation.success;

  const estimate = useCostEstimate({
    model: form.model,
    systemPrompt: form.prompt,
    userInput,
    maxTokens: 800,
  });

  const canRun = promptValid && userInput.trim().length > 0 && !loading;

  /**
   * Resolve metadados das skills selecionadas. Falha suave: um erro aqui
   * nunca deve impedir o teste do prompt.
   */
  const resolveSkills = async (): Promise<
    Array<{ id: string; name: string; description?: string; category?: string }>
  > => {
    if (skillIds.length === 0) return [];
    try {
      const rows = await getSkillsByIds(skillIds);
      return rows.slice(0, 100).map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description ?? undefined,
        category: s.category ?? undefined,
      }));
    } catch {
      return [];
    }
  };

  const runTest = async () => {
    if (!canRun) return;
    setLoading(true);
    setError(null);
    setResult(null);
    const resolvedSkills = await resolveSkills();
    try {
      const { data, error: invokeError } = await supabaseExternal.functions.invoke(
        'quick-agent-test',
        {
          body: {
            system_prompt: form.prompt,
            user_message: userInput.trim(),
            model: form.model,
            skills: resolvedSkills,
          },
        },
      );
      if (invokeError) throw new Error(invokeError.message);
      if (!data || typeof data !== 'object') throw new Error('Resposta inválida do gateway');
      const payload = data as Record<string, unknown>;
      if (payload.error) throw new Error(String(payload.error));

      const inputTokens = Number(payload.input_tokens ?? 0);
      const outputTokens = Number(payload.output_tokens ?? 0);
      // Custo medido pelo gateway. Sem preço cadastrado vem undefined:
      // estimamos localmente e deixamos claro que é estimativa.
      const measuredCostUsd = typeof payload.cost_usd === 'number' ? payload.cost_usd : undefined;
      const localCostUsd = costFromTokens(getModelPrice(form.model), inputTokens, outputTokens);
      // Sem `cost_usd` do gateway e sem preço no catálogo → desconhecido (null),
      // nunca NaN/$0 nem número inventado.
      const costUsd = measuredCostUsd ?? (Number.isFinite(localCostUsd) ? localCostUsd : null);
      const costIsEstimated = measuredCostUsd === undefined && costUsd !== null;

      const r: TestResult = {
        response: String(payload.response ?? ''),
        latency_ms: Number(payload.latency_ms ?? 0),
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        total_tokens: Number(payload.total_tokens ?? inputTokens + outputTokens),
        model_used: String(payload.model_used ?? form.model),
        cost_usd: costUsd,
        cost_brl: costUsd === null ? null : costUsd * USD_TO_BRL,
        cost_estimated: costIsEstimated,
        // O servidor é a fonte da verdade (dedupe/sanitização/limite de 25).
        // Fallback para o total enviado apenas se o campo não vier na resposta.
        skills_injected:
          typeof payload.skills_injected_count === 'number'
            ? payload.skills_injected_count
            : resolvedSkills.length,
      };
      setResult(r);
      toast.success('Teste executado', {
        description: `${formatLatency(r.latency_ms)} · ${formatBrl(r.cost_brl)}`,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Erro inesperado';
      setError(msg);
      toast.error('Falha ao executar teste', { description: msg });
    } finally {
      setLoading(false);
    }
  };

  const copyResponse = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.response);
      toast.success('Resposta copiada');
    } catch {
      toast.error('Não foi possível copiar');
    }
  };

  return (
    <div className="nexus-card space-y-3">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <p className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-1.5">
            <Play className="h-4 w-4" className="h-3.5 w-3.5 text-primary" />
            Bateria de testes
          </p>
          <p className="text-meta text-muted-foreground">
            Rode múltiplas execuções e compare resposta, custo e latência entre cenários.
          </p>
        </div>
        <div className="text-meta font-mono text-muted-foreground/80 text-right">
          est. {estimate.totalTokens.toLocaleString('pt-BR')} tk · {formatBrl(estimate.costBrl)}
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="qa-test-input" className="text-meta text-muted-foreground">
            Mensagem de teste
          </Label>
          <Select
            onValueChange={(val) => {
              const m = mocks.find((x) => x.label === val);
              if (m) setUserInput(m.input);
            }}
          >
            <SelectTrigger className="h-7 w-auto min-w-[160px] text-meta bg-secondary/40">
              <SelectValue className="h-4 w-4" placeholder="Mock por tipo" />
            </SelectTrigger>
            <SelectContent>
              {mocks.map((m) => (
                <SelectItem key={m.label} value={m.label} className="text-meta">
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Textarea
          id="qa-test-input"
          value={userInput}
          onChange={(e) => setUserInput(e.target.value)}
          rows={3}
          maxLength={4000}
          placeholder="Digite uma mensagem para testar o agente…"
          className="bg-secondary/50 border-border/50 text-body-sm resize-none"
        />
      </div>

      {!promptValid && (
        <div className="flex items-start gap-2 text-meta text-nexus-amber bg-nexus-amber/5 border border-nexus-amber/30 rounded-md p-2">
          <AlertCircle className="h-4 w-4" className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span>
            Complete o system prompt (incluindo as 4 seções obrigatórias) antes de testar.
          </span>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-meta text-muted-foreground/80 font-mono">
          modelo: {form.model} · max_tokens: 800
        </p>
        <Button
          type="button"
          size="sm"
          onClick={runTest}
          disabled={!canRun}
          aria-busy={loading}
          className="gap-1.5"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4" className="h-3.5 w-3.5 animate-spin" /> Executando…
            </>
          ) : result ? (
            <>
              <RotateCw className="h-4 w-4" className="h-3.5 w-3.5" /> Executar novamente
            </>
          ) : (
            <>
              <Play className="h-4 w-4" className="h-3.5 w-3.5" /> Executar teste
            </>
          )}
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 text-meta text-destructive bg-destructive/5 border border-destructive/30 rounded-md p-2.5"
        >
          <AlertCircle className="h-4 w-4" className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div role="status" aria-live="polite" className="space-y-2.5 pt-1">
          <div className="grid grid-cols-3 gap-2">
            <MetricCard
              icon={<Zap className="h-4 w-4" className="h-3.5 w-3.5" />}
              label="Latência"
              value={formatLatency(result.latency_ms)}
              tone="primary"
            />
            <MetricCard
              icon={<Wallet className="h-4 w-4" className="h-3.5 w-3.5" />}
              label={
                result.cost_usd === null
                  ? 'Custo'
                  : result.cost_estimated
                    ? 'Custo estimado'
                    : 'Custo real'
              }
              value={formatBrl(result.cost_brl)}
              hint={
                result.cost_estimated
                  ? `${formatUsd(result.cost_usd)} · estimado sem preço do gateway`
                  : formatUsd(result.cost_usd)
              }
              tone="emerald"
            />
            <MetricCard
              icon={<Hash className="h-4 w-4" className="h-3.5 w-3.5" />}
              label="Tokens"
              value={`${result.input_tokens}→${result.output_tokens}`}
              hint={`${result.total_tokens} total`}
              tone="muted"
            />
          </div>

          <div className="rounded-lg border border-nexus-emerald/30 bg-nexus-emerald/5 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-meta uppercase tracking-wider text-nexus-emerald font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" className="h-3 w-3" /> Resposta do agente
                {result.skills_injected > 0 && (
                  <span
                    title="Skills instaladas injetadas no system prompt desta execução"
                    className="ml-1 rounded-full border border-primary/30 bg-primary/10 px-1.5 py-px text-meta font-mono text-primary normal-case tracking-normal"
                  >
                    {result.skills_injected} skill{result.skills_injected > 1 ? 's' : ''} injetada
                    {result.skills_injected > 1 ? 's' : ''}
                  </span>
                )}
              </p>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={copyResponse}
                className="h-6 gap-1 text-meta"
              >
                <Copy className="h-4 w-4" className="h-3 w-3" /> Copiar
              </Button>
            </div>
            <pre className="whitespace-pre-wrap break-words text-meta text-foreground font-sans leading-relaxed max-h-64 overflow-y-auto">
              {result.response || (
                <span className="text-muted-foreground italic">(resposta vazia)</span>
              )}
            </pre>
            <p className="text-meta font-mono text-muted-foreground/70 pt-1 border-t border-nexus-emerald/15">
              servido por: {result.model_used}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

interface MetricCardProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
  tone: 'primary' | 'emerald' | 'muted';
}

function MetricCard({ icon, label, value, hint, tone }: MetricCardProps) {
  const toneClass =
    tone === 'primary'
      ? 'border-primary/30 bg-primary/5 text-primary'
      : tone === 'emerald'
        ? 'border-nexus-emerald/30 bg-nexus-emerald/5 text-nexus-emerald'
        : 'border-border bg-secondary/40 text-foreground';
  return (
    <div className={cn('rounded-lg border p-2.5', toneClass)}>
      <div className="flex items-center gap-1.5 text-meta uppercase tracking-wider opacity-80">
        {icon}
        {label}
      </div>
      <div className="text-body-sm font-mono font-semibold mt-1 tabular-nums">{value}</div>
      {hint && <div className="text-meta font-mono text-muted-foreground mt-0.5">{hint}</div>}
    </div>
  );
}
