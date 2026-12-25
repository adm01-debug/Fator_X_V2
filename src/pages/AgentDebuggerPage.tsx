import { useState } from 'react';
import { Bug, Pause, Play, SkipForward, Variable, MessageSquare, Wrench } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/shared/PageHeader';

type Step = {
  idx: number;
  type: 'llm' | 'tool' | 'memory' | 'decision';
  name: string;
  status: 'done' | 'current' | 'pending' | 'breakpoint';
  duration?: number;
};

const STEPS: Step[] = [
  { idx: 1, type: 'memory', name: 'Carregar contexto do usuário', status: 'done', duration: 42 },
  { idx: 2, type: 'llm', name: 'Classificar intenção', status: 'done', duration: 380 },
  { idx: 3, type: 'decision', name: 'Roteamento → tool', status: 'done', duration: 5 },
  { idx: 4, type: 'tool', name: 'search_knowledge_base()', status: 'breakpoint', duration: 220 },
  { idx: 5, type: 'llm', name: 'Sintetizar resposta', status: 'current', duration: 0 },
  { idx: 6, type: 'tool', name: 'log_interaction()', status: 'pending' },
  { idx: 7, type: 'memory', name: 'Atualizar memória', status: 'pending' },
];

export default function AgentDebuggerPage() {
  const [paused, setPaused] = useState(true);
  const [breakpoints, setBreakpoints] = useState<Set<number>>(new Set([4]));
  const [currentIdx, setCurrentIdx] = useState(4);

  const lastIdx = STEPS.length;
  const atEnd = currentIdx >= lastIdx;

  // Step over: avanca uma instrucao. Step into: entra na chamada de tool do passo atual.
  // Step out: pula o restante da chamada de tool em andamento. Sem arvore real de chamadas
  // no debugger, step into/out diferem de over apenas no agrupamento de tools consecutivas.
  const advance = (mode: 'over' | 'into' | 'out') => {
    setPaused(true);
    setCurrentIdx((idx) => {
      if (idx >= lastIdx) return idx;
      if (mode === 'over') return idx + 1;
      if (mode === 'into') return Math.min(idx + 1, lastIdx);
      let next = idx + 1;
      while (next <= lastIdx && STEPS[next - 1]?.type !== 'tool') next++;
      return Math.min(next, lastIdx);
    });
  };

  const resume = () => {
    setPaused(false);
    setCurrentIdx((idx) => {
      let next = idx + 1;
      while (next <= lastIdx && !breakpoints.has(next)) next++;
      return Math.min(next, lastIdx);
    });
  };

  const toggleBreakpoint = (idx: number) => {
    setBreakpoints((bp) => {
      const next = new Set(bp);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader className="h-4 w-4"
        title="Agent Debugger"
        description="Debug visual com breakpoints, step-into, inspeção de variáveis e watch expressions. Estilo Chrome DevTools."
      />

      <Card>
        <CardContent className="p-3 flex items-center gap-2">
          <Button
            size="sm"
            variant={paused ? 'default' : 'outline'}
            onClick={() => (paused ? resume() : setPaused(false))}
            disabled={atEnd && paused}
          >
            {paused ? (
              <>
                <Play className="h-4 w-4" className="h-3.5 w-3.5 mr-1" />
                Continuar
              </>
            ) : (
              <>
                <Pause className="h-4 w-4" className="h-3.5 w-3.5 mr-1" />
                Pausar
              </>
            )}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => advance('over')}
            disabled={atEnd}
            aria-label="Avançar uma instrução"
          >
            <SkipForward className="h-4 w-4" className="h-3.5 w-3.5 mr-1" />
            Step over
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => advance('into')}
            disabled={atEnd}
            aria-label="Entrar na chamada atual"
          >
            Step into
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => advance('out')}
            disabled={atEnd}
            aria-label="Sair da chamada atual"
          >
            Step out
          </Button>
          <div className="flex-1" />
          <Badge variant="outline" className="text-meta">
            Sessão: sess_a4f2e1 · {atEnd ? 'Execução concluída' : `Pausado em #${currentIdx}`}
          </Badge>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-body-sm flex items-center gap-2">
              <Bug className="h-4 w-4" />
              Trajetória de execução
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-[480px]">
              <div className="space-y-1">
                {STEPS.map((s) => {
                  const isBp = breakpoints.has(s.idx);
                  return (
                    <div
                      key={s.idx}
                      className={`flex items-center gap-3 p-2.5 rounded-md text-meta border ${
                        s.idx === currentIdx
                          ? 'border-nexus-amber/50 bg-nexus-amber/8 ring-1 ring-nexus-amber/30'
                          : s.status === 'breakpoint'
                            ? 'border-nexus-red/40 bg-nexus-red/5'
                            : s.status === 'done'
                              ? 'border-border/30 bg-muted/20'
                              : 'border-border/20 opacity-50'
                      }`}
                    >
                      <button
                        onClick={() => toggleBreakpoint(s.idx)}
                        className={`h-3 w-3 rounded-full border-2 transition-all ${isBp ? 'bg-nexus-red border-nexus-red' : 'border-border hover:border-nexus-red/50'}`}
                        title="Toggle breakpoint"
                      />
                      <span className="font-mono text-muted-foreground w-6">{s.idx}</span>
                      <Badge variant="outline" className="text-meta capitalize w-16 justify-center">
                        {s.type}
                      </Badge>
                      <span className="flex-1 font-mono">{s.name}</span>
                      {s.duration !== undefined && s.duration > 0 && (
                        <span className="text-muted-foreground font-mono">{s.duration}ms</span>
                      )}
                      {s.idx === currentIdx && s.idx <= lastIdx && (
                        <Badge className="text-meta bg-nexus-amber/20 text-nexus-amber">
                          ⏸ aqui
                        </Badge>
                      )}
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-body-sm">Inspetor</CardTitle>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="vars">
              <TabsList className="w-full">
                <TabsTrigger value="vars" className="flex-1">
                  <Variable className="h-4 w-4" className="h-3 w-3 mr-1" />
                  Vars
                </TabsTrigger>
                <TabsTrigger value="messages" className="flex-1">
                  <MessageSquare className="h-4 w-4" className="h-3 w-3 mr-1" />
                  Msgs
                </TabsTrigger>
                <TabsTrigger value="tools" className="flex-1">
                  <Wrench className="h-4 w-4" className="h-3 w-3 mr-1" />
                  Tools
                </TabsTrigger>
              </TabsList>
              <TabsContent
                value="vars"
                className="text-meta space-y-1.5 font-mono max-h-[420px] overflow-auto"
              >
                {[
                  { k: 'user_id', v: 'usr_8f2a1e', t: 'string' },
                  { k: 'intent', v: "'support_query'", t: 'string' },
                  { k: 'context_size', v: '2847', t: 'number' },
                  { k: 'kb_results', v: 'Array(5)', t: 'array' },
                  { k: 'confidence', v: '0.92', t: 'number' },
                  { k: 'tools_available', v: 'Array(7)', t: 'array' },
                  { k: 'memory_hits', v: '3', t: 'number' },
                ].map((v) => (
                  <div key={v.k} className="p-2 bg-muted/30 rounded flex items-center gap-2">
                    <span className="text-muted-foreground">{v.k}:</span>
                    <span className="text-primary">{v.v}</span>
                    <Badge variant="outline" className="ml-auto text-caption">
                      {v.t}
                    </Badge>
                  </div>
                ))}
              </TabsContent>
              <TabsContent
                value="messages"
                className="text-meta space-y-2 max-h-[420px] overflow-auto"
              >
                <div className="p-2.5 bg-muted/30 rounded">
                  <Badge className="text-meta mb-1">user</Badge>
                  <div>Como cancelo minha assinatura?</div>
                </div>
                <div className="p-2.5 bg-primary/8 rounded">
                  <Badge className="text-meta mb-1">assistant</Badge>
                  <div className="text-muted-foreground">[gerando resposta...]</div>
                </div>
              </TabsContent>
              <TabsContent
                value="tools"
                className="text-meta space-y-1.5 max-h-[420px] overflow-auto"
              >
                {[
                  'search_knowledge_base',
                  'create_ticket',
                  'send_email',
                  'log_interaction',
                  'fetch_user_plan',
                ].map((t) => (
                  <div key={t} className="p-2 bg-muted/30 rounded font-mono">
                    {t}()
                  </div>
                ))}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
