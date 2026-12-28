import { useState } from 'react';
import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import { Button } from '@/components/ui/button';
import { Play, Loader2, CheckCircle2, XCircle } from 'lucide-react';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { toast } from 'sonner';
import type { TestCase } from '@/types/agentTypes';
import { createEvaluationRun, updateEvaluationRun } from '@/services/evaluationsService';
import { carimboDoPai } from '@/lib/carimboDoPai';
import { logger } from '@/lib/logger';

/** Latência abaixo da qual ficam 95% das respostas; sem resposta não há medição. */
function p95(latencias: number[]): number | undefined {
  if (latencias.length === 0) return undefined;
  const ordenadas = [...latencias].sort((a, b) => a - b);
  return ordenadas[Math.ceil(ordenadas.length * 0.95) - 1];
}

interface TestExecutionPanelProps {
  testCases: TestCase[];
}

export function TestExecutionPanel({ testCases }: TestExecutionPanelProps) {
  const agent = useAgentBuilderStore((s) => s.agent);
  const updateAgent = useAgentBuilderStore((s) => s.updateAgent);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<
    Array<{ input: string; expected: string; actual: string; passed: boolean; latency_ms: number }>
  >([]);

  const handleRun = async () => {
    if (!agent.id) { toast.error('Salve o agente antes de testar'); return; }
    if (testCases.length === 0) { toast.error('Adicione test cases primeiro'); return; }
    setRunning(true);
    setResults([]);
    let runId: string | undefined;
    try {
      const config = agent as unknown as Record<string, unknown>;
      const systemPrompt = (config.system_prompt as string) || `You are ${agent.name}. ${agent.mission}`;
      const model = agent.model || 'claude-haiku-4-5-20251001';

      const { workspace_id } = await carimboDoPai('agents', agent.id);
      const run = await createEvaluationRun({
        name: `Testes do construtor: ${agent.name}`,
        agent_id: agent.id,
        test_cases: testCases.length,
        workspace_id,
      });
      runId = run.id;

      const { data, error } = await supabaseExternal.functions.invoke('test-runner', {
        body: {
          agent_id: agent.id,
          evaluation_run_id: runId,
          test_cases: testCases.map((tc) => ({ input: tc.input, expected_output: tc.expected_behavior || undefined, tags: tc.tags || [] })),
          model,
          system_prompt: systemPrompt,
        },
      });

      if (error) throw error;

      const batchResults = (data?.results ?? []) as Array<{ input: string; expected: string | null; actual: string | null; latency_ms: number; status: string; error?: string }>;
      const mapped = batchResults.map((r) => ({
        input: r.input,
        expected: r.expected ?? '',
        actual: r.actual ?? r.error ?? '',
        // Mesmo critério do servidor: o caso respondeu sem erro.
        passed: r.status === 'success',
        latency_ms: r.latency_ms,
      }));

      setResults(mapped);
      // A bateria não julga o conteúdo: só o que ela mediu entra no resumo, e quem
      // aprova o comportamento é a pessoa, no status de cada caso.
      const falhos = new Set(batchResults.flatMap((r, i) => (r.status === 'success' ? [] : [testCases[i]?.id])));
      updateAgent({
        test_cases: useAgentBuilderStore
          .getState()
          .agent.test_cases.map((t) => (falhos.has(t.id) ? { ...t, status: 'failed' as const } : t)),
        last_test_results: {
          latency_p95: p95(mapped.filter((r) => r.passed).map((r) => r.latency_ms)),
          timestamp: new Date().toISOString(),
          prompt_version: agent.system_prompt_version,
          model_used: model,
        },
      });
      const responderam = mapped.filter((r) => r.passed).length;
      const resumo = `${responderam} de ${mapped.length} casos responderam sem erro • Latência média: ${data?.avg_latency_ms ?? 0}ms`;
      if (responderam === mapped.length) toast.success(resumo);
      else toast.warning(resumo);
    } catch (e) {
      if (runId) {
        // A execução não aconteceu: a linha não pode ficar "em execução" para sempre.
        await updateEvaluationRun(runId, {
          status: 'failed',
          completed_at: new Date().toISOString(),
        }).catch((err: Error) => logger.warn('evaluation_run não encerrada', { runId, error: err.message }));
      }
      toast.error(e instanceof Error ? e.message : 'Erro inesperado');
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-dashed border-primary/30 bg-primary/5 p-6 text-center">
        <Play className="h-8 w-8 text-primary mx-auto mb-3" />
        <p className="text-body-sm font-semibold text-foreground mb-1">Executar Suite de Testes</p>
        <p className="text-meta text-muted-foreground mb-4">{testCases.length} test cases • Modelo: {agent.model}</p>
        <Button variant="default" size="sm" onClick={handleRun} disabled={running || testCases.length === 0}>
          {running ? (<><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Executando ({results.length}/{testCases.length})...</>) : (<><Play className="h-4 w-4 mr-2" /> Executar Testes</>)}
        </Button>
      </div>
      {results.length > 0 && (
        <div className="space-y-2">
          <p className="text-meta font-semibold text-foreground">Resultados: {results.filter((r) => r.passed).length}/{results.length} responderam sem erro</p>
          <p className="text-meta text-muted-foreground">Compare a resposta com o comportamento esperado e marque Aprovado ou Falhou em cada caso.</p>
          {results.map((r, i) => (
            <div key={i} className={`nexus-card text-meta ${r.passed ? 'border-nexus-emerald/30' : 'border-nexus-rose/30'}`}>
              <div className="flex items-center gap-2 mb-1">
                {r.passed ? <CheckCircle2 className="h-3.5 w-3.5 text-nexus-emerald" /> : <XCircle className="h-3.5 w-3.5 text-nexus-rose" />}
                <span className="font-mono text-muted-foreground">{r.latency_ms}ms</span>
              </div>
              <p className="text-foreground"><strong>Input:</strong> {r.input.substring(0, 100)}</p>
              {r.expected && <p className="text-muted-foreground mt-0.5"><strong>Expected:</strong> {r.expected.substring(0, 100)}</p>}
              <p className="text-muted-foreground mt-0.5"><strong>Output:</strong> {r.actual.substring(0, 200)}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
