import { useEffect, useState } from 'react';
import { Loader2, CheckCircle2, XCircle, Zap, DollarSign, Cpu, TrendingUp, RefreshCw, Play, Pencil, Save } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { SimulationSummary } from '@/services/agentTestSimulationService';
import { saveRun } from '@/services/savedTestRunsStore';
import { ErrorAnalysisPanel } from './ErrorAnalysisPanel';
import { toast } from 'sonner';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  summary: SimulationSummary | null;
  running: boolean;
  /** Disparado quando o usuário aciona "Executar". */
  onRun: (customInput: string, count: number, modo: ModoDeTeste) => void;
  agentName: string;
  /** Quando definido, substitui o título padrão (modo "ver run salvo"). */
  readOnlyTitle?: string;
  /** Esconde editor de prompt, seletor de contagem e botão Executar. */
  hideRunControls?: boolean;
  /** Necessário para salvar — id do agente atual. */
  agentId?: string;
}

type ModoDeTeste = NonNullable<SimulationSummary['modo']>;

const MAX_PROMPT_LEN = 1000;
/** A edge aceita cinco testes por minuto; a estimativa não chama ninguém. */
const COUNT_PRESETS: Record<ModoDeTeste, number[]> = { real: [1, 3, 5], estimativa: [10, 25, 50] };
const MODOS: Array<{ id: ModoDeTeste; nome: string }> = [
  { id: 'real', nome: 'Teste real' },
  { id: 'estimativa', nome: 'Estimativa' },
];
const EXPLICACAO: Record<ModoDeTeste, string> = {
  real: 'Cada execução chama o modelo com o prompt e as skills do agente, e consome créditos.',
  estimativa:
    'Os números são sorteados a partir dos traces reais. Não chama o modelo nem testa a resposta.',
};
const PLACEHOLDER =
  'Digite um prompt customizado para usar em todas as execuções. Deixe vazio para usar a amostra padrão (8 perguntas variadas de clientes).';

function formatCost(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return 'sem preço';
  if (v >= 1) return `$${v.toFixed(2)}`;
  return `$${v.toFixed(4)}`;
}

function successColor(rate: number): string {
  if (rate >= 90) return 'text-nexus-emerald';
  if (rate >= 70) return 'text-nexus-amber';
  return 'text-destructive';
}

function successBg(rate: number): string {
  if (rate >= 90) return 'bg-nexus-emerald/10 border-nexus-emerald/30';
  if (rate >= 70) return 'bg-nexus-amber/10 border-nexus-amber/30';
  return 'bg-destructive/10 border-destructive/30';
}

export function SimulationResultDialog({
  open, onOpenChange, summary, running, onRun, agentName,
  readOnlyTitle, hideRunControls = false, agentId,
}: Props) {
  const [prompt, setPrompt] = useState('');
  const [modo, setModo] = useState<ModoDeTeste>('real');
  const [count, setCount] = useState(COUNT_PRESETS.real[0]);
  const [saveName, setSaveName] = useState('');
  const [justSavedId, setJustSavedId] = useState<string | null>(null);

  // Reseta o prompt cada vez que o diálogo abre sem resultado prévio
  useEffect(() => {
    if (open && !summary && !running) {
      setPrompt('');
    }
    if (open) {
      setJustSavedId(null);
      setSaveName('');
    }
  }, [open, summary, running]);

  const trimmed = prompt.trim();
  const usingCustom = trimmed.length > 0;
  const overLimit = trimmed.length > MAX_PROMPT_LEN;
  const canSave = !!summary && !!agentId && !running;

  const handleSave = () => {
    if (!summary || !agentId) return;
    const defaultName = `Run ${new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · ${summary.successRate.toFixed(0)}% · ${summary.total} runs`;
    const saved = saveRun({
      agentId,
      name: saveName.trim() || defaultName,
      prompt: trimmed,
      summary,
    });
    setJustSavedId(saved.id);
    toast.success(`Test Run salvo: "${saved.name}"`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {readOnlyTitle ?? 'Testar agente'}
            {!readOnlyTitle && summary && !running && (
              <span className="ml-2 text-meta font-normal text-muted-foreground">
                {summary.total} execuções · {agentName}
              </span>
            )}
          </DialogTitle>
          <DialogDescription>
            {readOnlyTitle
              ? 'Visualizando resultado salvo. Use “Testar agente” no header para nova execução.'
              : EXPLICACAO[modo]}
          </DialogDescription>
        </DialogHeader>

        {!hideRunControls && (
        <>
        <div role="radiogroup" aria-label="Tipo de teste" className="flex items-center gap-1.5 rounded-lg border border-border bg-secondary/30 p-1 w-fit">
          {MODOS.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={modo === m.id}
              disabled={running}
              onClick={() => {
                setModo(m.id);
                setCount(COUNT_PRESETS[m.id][0]);
              }}
              className={`px-3 py-1 rounded-md text-meta font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                modo === m.id
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground hover:bg-secondary/60 disabled:opacity-50'
              }`}
            >
              {m.nome}
            </button>
          ))}
        </div>
        {/* Editor de prompt — sempre visível para permitir editar e re-rodar */}
        <div className="space-y-1.5">
          <label htmlFor="sim-prompt" className="flex items-center gap-1.5 text-meta font-medium text-foreground">
            <Pencil className="h-3 w-3 text-primary" aria-hidden="true" />
            Prompt de entrada
            <span className="text-muted-foreground font-normal">(opcional)</span>
          </label>
          <Textarea
            id="sim-prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={PLACEHOLDER}
            disabled={running}
            rows={3}
            maxLength={MAX_PROMPT_LEN + 50}
            className="text-meta font-mono resize-none"
            aria-describedby="sim-prompt-help"
          />
          <div id="sim-prompt-help" className="flex items-center justify-between text-meta text-muted-foreground">
            <span>
              {usingCustom
                ? `✓ Todas as ${count} execuções vão usar este prompt customizado`
                : 'Sem prompt: usa amostra padrão variada (8 perguntas)'}
            </span>
            <span className={overLimit ? 'text-destructive' : ''}>
              {trimmed.length}/{MAX_PROMPT_LEN}
            </span>
          </div>
        </div>

        {/* Seletor de contagem de execuções */}
        <div className="space-y-1.5">
          <span className="flex items-center gap-1.5 text-meta font-medium text-foreground">
            <RefreshCw className="h-3 w-3 text-primary" aria-hidden="true" />
            Número de execuções
          </span>
          <div
            role="radiogroup"
            aria-label="Número de execuções"
            className="flex items-center gap-1.5 rounded-lg border border-border bg-secondary/30 p-1 w-fit"
          >
            {COUNT_PRESETS[modo].map((c) => {
              const selected = count === c;
              return (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setCount(c)}
                  disabled={running}
                  className={`px-3 py-1 rounded-md text-meta font-mono font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    selected
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground hover:bg-secondary/60 disabled:opacity-50'
                  }`}
                >
                  {c} runs
                </button>
              );
            })}
            <span className="text-meta text-muted-foreground/70 ml-1.5 pr-1">
              Mais runs = estatísticas mais estáveis
            </span>
          </div>
        </div>
        </>
        )}

        {running && (
          <div className="flex flex-col items-center justify-center py-12 gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
            <p className="text-body-sm text-muted-foreground">{modo === 'real' ? `Executando ${count} teste(s) com o modelo…` : `Estimando ${count} execuções…`}</p>
          </div>
        )}

        {!running && summary && (
          <div className="space-y-4">
            {/* Status header */}
            <div className={`flex items-center justify-between rounded-xl border px-4 py-3 ${successBg(summary.successRate)}`}>
              <div className="flex items-center gap-3 text-body-sm">
                <span className="inline-flex items-center gap-1.5 text-nexus-emerald font-semibold">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> {summary.passed} OK
                </span>
                <span className="text-muted-foreground">·</span>
                <span className="inline-flex items-center gap-1.5 text-destructive font-semibold">
                  <XCircle className="h-4 w-4" aria-hidden="true" /> {summary.failed} erro{summary.failed !== 1 ? 's' : ''}
                </span>
              </div>
              <div className="text-right">
                <p className="text-meta uppercase tracking-wider text-muted-foreground">
                  {summary.modo === 'real' ? 'Respondidas' : 'Taxa estimada'}
                </p>
                <p className={`text-2xl font-heading font-extrabold tabular-nums ${successColor(summary.successRate)}`}>
                  {summary.successRate.toFixed(0)}%
                </p>
              </div>
            </div>

            {/* Mini stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <MiniStat icon={Zap} label="Latência média" value={`${summary.avgLatency}ms`} />
              <MiniStat icon={TrendingUp} label="p95 latência" value={`${summary.p95Latency}ms`} />
              <MiniStat icon={DollarSign} label="Custo total" value={formatCost(summary.totalCost)} />
              <MiniStat icon={Cpu} label="Tokens totais" value={summary.totalTokens.toLocaleString('pt-BR')} />
            </div>

            {/* Runs table */}
            <div className="rounded-lg border border-border/50 overflow-hidden">
              <div className="max-h-[280px] overflow-y-auto">
                <table className="w-full text-meta">
                  <thead className="bg-secondary/40 sticky top-0">
                    <tr className="text-left text-muted-foreground border-b border-border/50">
                      <th scope="col" className="py-2 px-2 font-medium w-8">#</th>
                      <th scope="col" className="py-2 px-2 font-medium w-16">Status</th>
                      <th scope="col" className="py-2 px-2 font-medium">Input</th>
                      <th scope="col" className="py-2 px-2 font-medium text-right">Latência</th>
                      <th scope="col" className="py-2 px-2 font-medium text-right">Tokens</th>
                      <th scope="col" className="py-2 px-2 font-medium text-right">Custo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.runs.map((r) => (
                      <tr key={r.id} className="border-b border-border/30 last:border-0 hover:bg-secondary/20">
                        <td className="py-1.5 px-2 font-mono text-muted-foreground">{r.id}</td>
                        <td className="py-1.5 px-2">
                          {r.status === 'success' ? (
                            <span className="inline-flex items-center gap-1 text-nexus-emerald">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> OK
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 text-destructive"
                              title={r.error_message ?? (r.error_type ? `Tipo de erro: ${r.error_type}` : undefined)}
                            >
                              <XCircle className="h-3 w-3" aria-hidden="true" />
                              {r.error_type ? r.error_type.replace('_', ' ') : 'Err'}
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-foreground max-w-[280px]">
                          <p className="truncate" title={r.input}>{r.input}</p>
                          {(r.output || r.error_message) && (
                            <p className={`whitespace-pre-wrap ${r.error_message ? 'text-destructive' : 'text-muted-foreground'}`}>
                              {r.error_message ?? r.output}
                            </p>
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-right tabular-nums text-muted-foreground">{r.latency_ms}ms</td>
                        <td className="py-1.5 px-2 text-right tabular-nums text-muted-foreground">{r.tokens_used.toLocaleString('pt-BR')}</td>
                        <td className="py-1.5 px-2 text-right tabular-nums text-muted-foreground">{formatCost(r.cost_usd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Análise de erros + sugestões de guardrails */}
            <ErrorAnalysisPanel runs={summary.runs} />
          </div>
        )}

        {/* Salvar como Test Run — só com summary, agentId e fora do modo somente leitura */}
        {canSave && !hideRunControls && (
          <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2">
            <label htmlFor="sim-save-name" className="flex items-center gap-1.5 text-meta font-medium text-foreground">
              <Save className="h-3 w-3 text-primary" aria-hidden="true" />
              Salvar este Test Run
              <span className="text-muted-foreground font-normal">(opcional, fica no histórico do agente)</span>
            </label>
            <div className="flex items-center gap-2">
              <Input
                id="sim-save-name"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                placeholder={`Ex.: Baseline antes da v${new Date().getDate()} — deixe vazio para nome automático`}
                disabled={!!justSavedId}
                maxLength={80}
                className="h-8 text-meta"
              />
              <Button
                size="sm"
                variant={justSavedId ? 'outline' : 'default'}
                onClick={handleSave}
                disabled={!!justSavedId}
                className="h-8 gap-1.5 shrink-0"
              >
                <Save className="h-3.5 w-3.5" />
                {justSavedId ? 'Salvo ✓' : 'Salvar'}
              </Button>
            </div>
            {justSavedId && (
              <p className="text-meta text-nexus-emerald">
                Disponível em “Test Runs salvos” na página do agente.
              </p>
            )}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          {!hideRunControls && (
            <Button
              variant={summary ? 'outline' : 'default'}
              size="sm"
              onClick={() => onRun(trimmed, count, modo)}
              disabled={running || overLimit}
            >
              {summary ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Repetir
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 mr-1.5" /> Executar
                </>
              )}
            </Button>
          )}
          <Button variant={summary ? 'default' : 'outline'} size="sm" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MiniStat({ icon: Icon, label, value }: { icon: typeof Zap; label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border/50 bg-card/50 p-2.5">
      <div className="flex items-center gap-1.5 text-meta uppercase tracking-wider text-muted-foreground mb-1">
        <Icon className="h-3 w-3" aria-hidden="true" />
        {label}
      </div>
      <p className="text-body-sm font-mono font-semibold text-foreground tabular-nums">{value}</p>
    </div>
  );
}
