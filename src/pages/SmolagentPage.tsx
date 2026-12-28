import { useState, useRef, useEffect, useCallback } from 'react';
import { logger } from '@/lib/logger';
import { PageHeader } from '@/components/shared/PageHeader';
import { InfoHint } from '@/components/shared/InfoHint';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Loader2, Play, Trash2, ChevronDown, ChevronRight, Clock, Cpu, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { StreamingChat } from '@/components/shared/StreamingChat';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { formatNumber } from '@/lib/format';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyData = Record<string, any>;

interface AgentStep {
  step: number;
  thought: string;
  action: string;
  action_input: string;
  observation: string;
  latency_ms?: number;
  tokens?: number;
}
interface AgentResult {
  answer: string;
  steps: AgentStep[];
  total_steps: number;
  total_tokens: number;
  total_cost_usd: number;
  total_latency_ms: number;
}

export default function SmolagentPage() {
  const [task, setTask] = useState('');
  const [model, setModel] = useState('huggingface/Qwen/Qwen3-30B-A3B');
  const [maxSteps, setMaxSteps] = useState(8);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AgentResult | null>(null);
  const [tools, setTools] = useState<string[]>([]);
  const [toolsState, setToolsState] = useState<'loading' | 'error' | 'ready'>('loading');
  const [toolsError, setToolsError] = useState<Error | null>(null);
  const [expandedSteps, setExpandedSteps] = useState<Set<number>>(new Set());
  const resultRef = useRef<HTMLDivElement>(null);

  const loadTools = useCallback(() => {
    setToolsState('loading');
    supabase.functions
      .invoke('smolagent-runtime', { body: { action: 'list_tools' } })
      .then(({ data, error }) => {
        if (error) throw error;
        if (data?.tools) setTools(data.tools.map((t: AnyData) => t.name));
        setToolsState('ready');
      })
      .catch((err) => {
        logger.warn('Failed to fetch smolagent tools', {
          error: err instanceof Error ? err.message : String(err),
        });
        setToolsError(err instanceof Error ? err : new Error(String(err)));
        setToolsState('error');
      });
  }, []);

  useEffect(() => {
    loadTools();
  }, [loadTools]);

  const handleRun = async () => {
    if (!task.trim()) {
      toast.error('Descreva a tarefa');
      return;
    }
    setLoading(true);
    setResult(null);
    try {
      const { data, error } = await supabaseExternal.functions.invoke('smolagent-runtime', {
        body: { action: 'run', task, model, max_steps: maxSteps },
      });
      if (error) throw error;
      setResult(data as AgentResult);
      toast.success(`Completou em ${data.total_steps} passos`);
    } catch (err) {
      toast.error('Erro', { description: err instanceof Error ? err.message : 'Erro' });
    } finally {
      setLoading(false);
    }
  };

  const toggleStep = (idx: number) => {
    setExpandedSteps((prev) => {
      const n = new Set(prev);
      if (n.has(idx)) n.delete(idx);
      else n.add(idx);
      return n;
    });
  };

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Smolagent Runtime"
        description="Runtime ReAct Agent — Pense, Aja, Observe, Repita"
        gradient={false}
      />
      <InfoHint title="O que é o Smolagent?">
        Runtime autônomo baseado no padrão ReAct. Recebe uma tarefa, pensa, executa ferramentas
        (busca web, edge functions, APIs), observa e repete até a resposta final.
      </InfoHint>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="lg:col-span-2 space-y-4">
          <div className="rounded-lg border border-border p-4 space-y-4">
            <h3 className="font-semibold text-body-sm">Configuração</h3>
            <div className="space-y-2">
              <Label htmlFor="smolagentpage-tarefa">Tarefa</Label>
              <Textarea
                id="smolagentpage-tarefa"
                placeholder="Ex: Pesquise sobre IA generativa e crie um resumo..."
                value={task}
                onChange={(e) => setTask(e.target.value)}
                rows={5}
              />
            </div>
            <div className="space-y-2">
              <Label>Modelo</Label>
              <Select value={model} onValueChange={setModel}>
                <SelectTrigger aria-label="Model">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="huggingface/Qwen/Qwen3-30B-A3B">Qwen3 30B (Free)</SelectItem>
                  <SelectItem value="huggingface/meta-llama/Llama-4-Scout-17B-16E-Instruct">
                    Llama 4 Scout 17B
                  </SelectItem>
                  <SelectItem value="huggingface/mistralai/Mistral-Small-24B-Instruct-2501">
                    Mistral Small 24B
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Max Steps: {maxSteps}</Label>
              <Slider
                aria-label="Modelo"
                value={[maxSteps]}
                onValueChange={([v]) => setMaxSteps(v)}
                min={1}
                max={20}
                step={1}
              />
            </div>
            <Button onClick={handleRun} disabled={loading} className="w-full">
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <Play className="h-4 w-4 mr-2" />
              )}
              {loading ? 'Executando...' : 'Executar'}
            </Button>
            {result && (
              <Button
                variant="ghost"
                size="sm"
                className="w-full text-muted-foreground"
                onClick={() => setResult(null)}
              >
                <Trash2 className="h-3.5 w-3.5 mr-1" /> Limpar
              </Button>
            )}
          </div>
          {tools.length > 0 && (
            <div className="rounded-lg border border-border p-4">
              <h3 className="font-semibold text-body-sm mb-2 flex items-center gap-1.5">
                <Wrench className="h-3.5 w-3.5" /> Tools ({tools.length})
              </h3>
              <div className="flex flex-wrap gap-1">
                {tools.map((t) => (
                  <Badge key={t} variant="outline" className="text-meta">
                    {t}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-3 space-y-4" ref={resultRef}>
          {loading && (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <Loader2 className="h-10 w-10 animate-spin text-primary" />
              <p className="text-body-sm text-muted-foreground animate-pulse">Agente pensando...</p>
            </div>
          )}
          {result && !loading && (
            <>
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-4">
                <Label className="text-meta text-primary mb-1 block">Resposta Final</Label>
                <p className="text-body-sm whitespace-pre-wrap">{result.answer}</p>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                <div className="rounded-lg border border-border p-3 text-center">
                  <p className="text-title-sm font-bold">{result.total_steps}</p>
                  <p className="text-meta text-muted-foreground">Passos</p>
                </div>
                <div className="rounded-lg border border-border p-3 text-center">
                  <p className="text-title-sm font-bold">{formatNumber(result.total_tokens)}</p>
                  <p className="text-meta text-muted-foreground">Tokens</p>
                </div>
                <div className="rounded-lg border border-border p-3 text-center">
                  <p className="text-title-sm font-bold">
                    {((result.total_latency_ms || 0) / 1000).toFixed(1)}s
                  </p>
                  <p className="text-meta text-muted-foreground">Latência</p>
                </div>
                <div className="rounded-lg border border-border p-3 text-center">
                  <p className="text-title-sm font-bold">${result.total_cost_usd?.toFixed(4)}</p>
                  <p className="text-meta text-muted-foreground">Custo</p>
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-meta text-muted-foreground">Passos de Execução</Label>
                {result.steps?.map((step, idx) => (
                  <div key={idx} className="rounded-lg border border-border overflow-hidden">
                    <button
                      type="button"
                      onClick={() => toggleStep(idx)}
                      className="w-full flex items-center justify-between p-3 hover:bg-secondary/30 transition-colors text-left"
                    >
                      <div className="flex items-center gap-2">
                        {expandedSteps.has(idx) ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                        <Badge variant="outline" className="text-meta">
                          Step {step.step}
                        </Badge>
                        <span className="text-meta font-medium">{step.action || 'think'}</span>
                      </div>
                      <div className="flex items-center gap-2 text-meta text-muted-foreground">
                        {step.latency_ms && (
                          <span className="flex items-center gap-0.5">
                            <Clock className="h-2.5 w-2.5" />
                            {step.latency_ms}ms
                          </span>
                        )}
                        {step.tokens && (
                          <span className="flex items-center gap-0.5">
                            <Cpu className="h-2.5 w-2.5" />
                            {step.tokens}t
                          </span>
                        )}
                      </div>
                    </button>
                    {expandedSteps.has(idx) && (
                      <div className="border-t border-border p-3 bg-muted/20 space-y-2 text-meta">
                        {step.thought && (
                          <div>
                            <span className="font-semibold text-primary">💭 Thought:</span>
                            <pre className="whitespace-pre-wrap mt-1 text-muted-foreground">
                              {step.thought}
                            </pre>
                          </div>
                        )}
                        {step.action_input && (
                          <div>
                            <span className="font-semibold text-accent-foreground">⚡ Input:</span>
                            <pre className="whitespace-pre-wrap mt-1 text-muted-foreground">
                              {step.action_input}
                            </pre>
                          </div>
                        )}
                        {step.observation && (
                          <div>
                            <span className="font-semibold text-secondary-foreground">
                              👁 Observation:
                            </span>
                            <pre className="whitespace-pre-wrap mt-1 text-muted-foreground">
                              {step.observation.substring(0, 1000)}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
          {!result && !loading && (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="text-5xl mb-4">🤖</div>
              <h2 className="text-title-sm font-semibold mb-1">Smolagent Runtime</h2>
              <p className="text-body-sm text-muted-foreground max-w-md">
                Descreva uma tarefa e o agente autônomo irá executá-la.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Streaming Sandbox / Playground */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="p-6 space-y-4 flex flex-col h-[600px]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                <Cpu className="w-4 h-4 text-primary" />
              </div>
              <div>
                <h3 className="text-body-sm font-bold">Conversa autônoma</h3>
                <p className="text-meta text-muted-foreground uppercase tracking-wider">
                  ReAct Loop Playground
                </p>
              </div>
            </div>
            <Badge
              variant="outline"
              className="text-meta bg-nexus-green/10 text-nexus-green border-nexus-green/20"
            >
              Transmissão ativa
            </Badge>
          </div>

          <div className="flex-1 min-h-0 border border-border/50 rounded-xl overflow-hidden bg-muted/5">
            <StreamingChat
              endpoint="/functions/v1/smolagent-runtime"
              placeholder="Desafie o agente: 'Analise o sentimento desta frase e traduza para inglês'..."
              buildBody={(msg) => ({ task: msg, agent_id: 'default', stream: true, model })}
            />
          </div>
        </div>

        <div className="p-6 space-y-4 h-[600px] overflow-y-auto">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center">
              <Wrench className="w-4 h-4 text-accent" />
            </div>
            <div>
              <h3 className="text-body-sm font-bold">Ferramentas disponíveis</h3>
              <p className="text-meta text-muted-foreground uppercase tracking-wider">
                Capabilities Registry
              </p>
            </div>
          </div>

          <div className="grid gap-3">
            {tools.map((t) => (
              <div
                key={t}
                className="p-3 rounded-lg border border-border/50 bg-muted/5 hover:border-primary/30 transition-all group"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-meta font-mono font-bold text-primary">{t}</span>
                  <Badge variant="secondary" className="text-[9px]">
                    Edge Tool
                  </Badge>
                </div>
                <p className="text-meta text-muted-foreground line-clamp-2">
                  Integrated capability for {t.replace(/_/g, ' ')} operations within the ReAct loop.
                </p>
              </div>
            ))}
            {toolsState === 'loading' && (
              <div className="py-12 text-center text-muted-foreground text-meta animate-pulse">
                Carregando inventário de ferramentas...
              </div>
            )}
            {toolsState === 'error' && (
              <QueryErrorState
                error={toolsError}
                onRetry={loadTools}
                title="Não foi possível carregar o inventário de ferramentas"
              />
            )}
            {toolsState === 'ready' && tools.length === 0 && (
              <div className="py-12 text-center text-muted-foreground text-meta">
                Nenhuma ferramenta exposta pelo runtime.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
