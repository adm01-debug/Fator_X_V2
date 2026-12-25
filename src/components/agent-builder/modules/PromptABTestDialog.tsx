/**
 * Etapa 135 do `docs/qa/04-PLANO.md` (achado UI-MOCK-01).
 *
 * Antes: laço sobre 5 perguntas fixas, `setTimeout(800)` para parecer trabalho e
 * métricas sorteadas (`quality: 70 + Math.random() * 30`, `speed`,
 * `adherence`), um "vencedor" calculado sobre os sorteios e um placar de
 * vitórias. Nenhuma chamada de LLM em ponto algum. O texto exibido como
 * "resposta do agente" era template string montada com a própria pergunta.
 *
 * Agora: cada pergunta é enviada de verdade, duas vezes por vez (versão A e
 * versão B), para a edge `quick-agent-test` — o mesmo padrão de invocação de
 * `QuickAgentTestPanel.tsx`. O que aparece é a resposta real e a latência real
 * (`Date.now()` em volta da chamada). Qualidade, aderência e "vencedor" saíram:
 * não existe medição para eles neste sistema, e um placar sorteado é pior que
 * nenhum placar. Para comparar variantes com estatística, o caminho é a página
 * de Experimentos (`prompt_experiments` + `compute_experiment_stats`).
 *
 * Custo: cada execução faz 10 chamadas reais ao LLM (5 perguntas × 2 versões).
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Play, Loader2, GitBranch, ArrowRight, Info, FlaskConical } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { toast } from 'sonner';
import { supabaseExternal } from '@/integrations/supabase/externalClient';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  versionA: { version: number; content: string };
  versionB: { version: number; content: string };
  agentId?: string;
  model?: string;
}

const PERGUNTAS = [
  'Como cancelo minha assinatura?',
  'Quais os benefícios do plano Premium?',
  'Vocês aceitam Pix?',
  'O agente pode falar em inglês?',
  'Como resetar minha senha?',
];

interface Lado {
  texto: string | null;
  erro: string | null;
  latenciaMs: number | null;
}

interface Resultado {
  id: number;
  input: string;
  a: Lado;
  b: Lado;
}

async function perguntar(
  systemPrompt: string,
  userMessage: string,
  model: string | undefined,
): Promise<Lado> {
  const inicio = Date.now();
  try {
    const { data, error } = await supabaseExternal.functions.invoke('quick-agent-test', {
      body: {
        system_prompt: systemPrompt,
        user_message: userMessage,
        ...(model ? { model } : {}),
      },
    });
    const latenciaMs = Date.now() - inicio;
    if (error) throw new Error(error.message);
    if (!data || typeof data !== 'object') throw new Error('Resposta inválida do gateway');
    const payload = data as Record<string, unknown>;
    if (payload.error) throw new Error(String(payload.error));
    return {
      texto: String(payload.response ?? '') || null,
      erro: null,
      latenciaMs: Number(payload.latency_ms ?? latenciaMs),
    };
  } catch (err) {
    return {
      texto: null,
      erro: err instanceof Error ? err.message : 'Falha ao chamar o modelo',
      latenciaMs: Date.now() - inicio,
    };
  }
}

export function PromptABTestDialog({
  open,
  onOpenChange,
  versionA,
  versionB,
  model,
}: Props) {
  const navigate = useNavigate();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<Resultado[]>([]);

  const runTest = async () => {
    setRunning(true);
    setProgress(0);
    setResults([]);

    for (let i = 0; i < PERGUNTAS.length; i++) {
      const input = PERGUNTAS[i];
      const [a, b] = await Promise.all([
        perguntar(versionA.content, input, model),
        perguntar(versionB.content, input, model),
      ]);
      setResults((prev) => [...prev, { id: i + 1, input, a, b }]);
      setProgress(((i + 1) / PERGUNTAS.length) * 100);
    }

    setRunning(false);
    toast.success('Comparação concluída.');
  };

  const falhas = results.filter((r) => r.a.erro && r.b.erro).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0">
        <DialogHeader className="p-6 pb-2">
          <DialogTitle className="flex items-center gap-2">
            <ArrowRight className="h-4 w-4" className="h-4 w-4 text-primary" />
            Comparar v{versionA.version} com v{versionB.version}
          </DialogTitle>
          <DialogDescription>
            As mesmas {PERGUNTAS.length} perguntas são enviadas ao modelo real com cada versão do
            prompt, uma ao lado da outra. Só a resposta e o tempo de resposta são medidos.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 space-y-6">
          {!results.length && !running && (
            <div className="flex flex-col items-center justify-center py-12 text-center space-y-4">
              <div className="h-16 w-16 rounded-full bg-primary/10 flex items-center justify-center">
                <GitBranch className="h-4 w-4" className="h-8 w-8 text-primary" />
              </div>
              <div>
                <h3 className="text-title-sm font-bold">Comparar as duas versões</h3>
                <p className="text-body-sm text-muted-foreground max-w-md">
                  Serão {PERGUNTAS.length} perguntas × 2 versões = {PERGUNTAS.length * 2} chamadas
                  reais ao modelo, com custo de LLM por clique.
                </p>
              </div>
              <Button onClick={runTest} className="gap-2">
                <Play className="h-4 w-4" /> Executar comparação
              </Button>
            </div>
          )}

          {running && (
            <div className="py-12 space-y-4">
              <div className="flex items-center justify-between text-meta font-medium">
                <span>Consultando o modelo...</span>
                <span>{Math.round(progress)}%</span>
              </div>
              <Progress className="h-4 w-4" value={progress} className="h-1.5" />
              <div className="flex justify-center">
                <Loader2 className="h-4 w-4" className="h-8 w-8 animate-spin text-primary/40" />
              </div>
            </div>
          )}

          {results.length > 0 && (
            <div className="space-y-4 pb-6">
              {falhas > 0 && (
                <p className="text-meta text-destructive font-medium">
                  {falhas} de {results.length} perguntas falharam nas duas versões.
                </p>
              )}
              {results.map((r) => (
                <div key={r.id} className="rounded-xl border border-border overflow-hidden">
                  <div className="bg-muted/30 px-4 py-2 text-meta font-bold border-b">
                    PERGUNTA #{r.id}: {r.input}
                  </div>
                  <div className="grid grid-cols-2 divide-x divide-border">
                    {([
                      ['A', versionA.version, r.a],
                      ['B', versionB.version, r.b],
                    ] as const).map(([lado, versao, resultado]) => (
                      <div key={lado} className="p-4 text-meta space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold opacity-50">v{versao}</span>
                          <span className="opacity-50 font-mono">
                            {resultado.latenciaMs === null
                              ? ''
                              : `${resultado.latenciaMs} ms`}
                          </span>
                        </div>
                        {resultado.erro ? (
                          <p className="text-destructive leading-relaxed">{resultado.erro}</p>
                        ) : (
                          <p className="leading-relaxed whitespace-pre-wrap">{resultado.texto}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter className="p-6 border-t bg-muted/10">
          <div className="flex items-center gap-2 mr-auto text-meta text-muted-foreground">
            <Info className="h-4 w-4" className="h-3 w-3" />
            Resposta e tempo reais. Para decidir vencedor com estatística, use Experimentos.
          </div>
          <Button
            variant="outline"
            className="gap-2"
            onClick={() => {
              onOpenChange(false);
              navigate('/prompts/experiments');
            }}
          >
            <FlaskConical className="h-4 w-4" className="h-3.5 w-3.5" /> Experimentos
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
          {results.length > 0 && (
            <Button className="gap-2" onClick={runTest} disabled={running}>
              <Play className="h-4 w-4" className="h-3.5 w-3.5" /> Executar de novo
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
