import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bug,
  SkipForward,
  Variable,
  MessageSquare,
  Wrench,
  Loader2,
  AlertCircle,
  RefreshCw,
  ListTree,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/shared/PageHeader';
import { Link } from 'react-router-dom';
import { listAgentTraces, type AgentTraceRow } from '@/services/agentTracesService';

/**
 * A tela era um mockup: sete passos escritos no arquivo, sessao `sess_a4f2e1`
 * inventada, variaveis e mensagens fixas. Agora a trajetoria e a ultima execucao
 * de verdade de `agent_traces` (agrupada por `session_id`), e o inspetor mostra
 * o evento real: input, output e metadata da trace selecionada.
 */

type TipoDePasso = 'llm' | 'tool' | 'memory' | 'decision' | 'guardrail' | 'erro';

function tipoDoEvento(evento: string, level: AgentTraceRow['level']): TipoDePasso {
  if (level === 'error') return 'erro';
  if (evento.includes('guardrail') || evento.includes('injection') || evento.includes('toxicity'))
    return 'guardrail';
  if (evento.includes('downstream')) return 'tool';
  if (evento.includes('memory')) return 'memory';
  if (evento.includes('route') || evento.includes('decision')) return 'decision';
  return 'llm';
}

function nomeDoPasso(t: AgentTraceRow, indice: number): string {
  const entrada = t.input as Record<string, unknown> | null;
  const modelo = entrada && typeof entrada.model === 'string' ? entrada.model : null;
  return modelo ? `${t.event} · ${modelo}` : `${t.event} · passo ${indice}`;
}

function textoDe(valor: unknown): string {
  if (valor === null || valor === undefined) return '—';
  if (typeof valor === 'string') return valor;
  try {
    return JSON.stringify(valor, null, 2);
  } catch {
    return String(valor);
  }
}

function achatar(
  prefixo: string,
  valor: unknown,
  saida: Array<{ k: string; v: string; t: string }>,
) {
  if (valor === null || valor === undefined) {
    saida.push({ k: prefixo, v: '—', t: 'null' });
    return;
  }
  if (Array.isArray(valor)) {
    saida.push({ k: prefixo, v: `Array(${valor.length})`, t: 'array' });
    return;
  }
  if (typeof valor === 'object') {
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
      achatar(prefixo ? `${prefixo}.${k}` : k, v, saida);
    }
    return;
  }
  saida.push({ k: prefixo, v: String(valor), t: typeof valor });
}

export default function AgentDebuggerPage() {
  const [todas, setTodas] = useState<AgentTraceRow[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [indice, setIndice] = useState(0);
  const [sessaoManual, setSessaoManual] = useState('');
  const [breakpoints, setBreakpoints] = useState<Set<number>>(new Set());

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const { traces: linhas } = await listAgentTraces({ sinceHours: 48, limit: 200 });
      setTodas([...linhas].reverse());
      setIndice(0);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao ler as execuções recentes.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const traces = useMemo(() => {
    const filtro = sessaoManual.trim().toLowerCase();
    if (!filtro) return todas;
    return todas.filter((t) => (t.session_id ?? '').toLowerCase().includes(filtro));
  }, [todas, sessaoManual]);

  const passo = traces[indice] ?? null;
  const sessaoAtual = passo?.session_id || sessaoManual.trim();
  const noFim = indice >= traces.length;

  const variaveis = useMemo(() => {
    if (!passo) return [];
    const saida: Array<{ k: string; v: string; t: string }> = [];
    achatar('metadata', passo.metadata, saida);
    achatar('input', passo.input, saida);
    if (passo.latency_ms !== null)
      saida.push({ k: 'latency_ms', v: String(passo.latency_ms), t: 'number' });
    if (passo.tokens_used !== null)
      saida.push({ k: 'tokens_used', v: String(passo.tokens_used), t: 'number' });
    if (passo.cost_usd !== null)
      saida.push({ k: 'cost_usd', v: String(passo.cost_usd), t: 'number' });
    return saida;
  }, [passo]);

  const ferramentas = useMemo(
    () => traces.filter((t) => t.event.includes('downstream') || t.event.includes('tool')),
    [traces],
  );

  const avancar = (modo: 'over' | 'into' | 'out') => {
    setIndice((atual) => {
      if (atual >= traces.length) return atual;
      if (modo === 'over') return atual + 1;
      if (modo === 'into') return Math.min(atual + 1, traces.length);
      let proximo = atual + 1;
      while (proximo < traces.length && traces[proximo].event !== 'downstream_call') proximo++;
      return Math.min(proximo, traces.length);
    });
  };

  const continuar = () => {
    setIndice((atual) => {
      let proximo = atual + 1;
      while (proximo < traces.length && !breakpoints.has(proximo + 1)) proximo++;
      return Math.min(proximo, traces.length);
    });
  };

  const alternarBreakpoint = (posicao: number) => {
    setBreakpoints((prev) => {
      const proximo = new Set(prev);
      if (proximo.has(posicao)) proximo.delete(posicao);
      else proximo.add(posicao);
      return proximo;
    });
  };

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Depurador de agentes"
        description="Passo a passo da última execução real registrada em agent_traces, com inspeção de input, saída e metadados."
        actions={
          <div className="flex items-center gap-2">
            <Input
              value={sessaoManual}
              onChange={(e) => {
                setSessaoManual(e.target.value);
                // Passo e breakpoints são posições na lista filtrada.
                setIndice(0);
                setBreakpoints(new Set());
              }}
              placeholder="Session ID (opcional)"
              className="w-[240px] font-mono text-meta"
              aria-label="Session ID"
            />
            <Button
              variant="outline"
              size="sm"
              disabled={carregando}
              onClick={() => void carregar()}
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${carregando ? 'animate-spin' : ''}`} />
              Atualizar
            </Button>
          </div>
        }
      />

      {erro && !carregando && (
        <Card className="border-nexus-red/30 bg-nexus-red/5">
          <CardContent className="p-4 flex items-center gap-3 text-meta">
            <AlertCircle className="h-5 w-5 text-nexus-red" />
            <span className="flex-1">{erro}</span>
            <Button variant="outline" size="sm" onClick={() => void carregar()}>
              Tentar de novo
            </Button>
          </CardContent>
        </Card>
      )}

      {carregando && (
        <Card>
          <CardContent className="p-6 flex items-center gap-3 text-meta text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando as execuções das últimas 48
            horas…
          </CardContent>
        </Card>
      )}

      {!carregando && todas.length === 0 && !erro && (
        <Card>
          <CardContent className="p-6 space-y-3">
            <div className="text-body-sm font-semibold">
              Nenhuma execução registrada nas últimas 48 horas
            </div>
            <p className="text-meta text-muted-foreground">
              Toda chamada feita pelo llm-gateway grava uma trace. Se o agente ainda não foi usado,
              não há o que depurar.
            </p>
            <Button asChild variant="outline">
              <Link to="/agents">Ir para os agentes</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {!carregando && todas.length > 0 && traces.length === 0 && (
        <Card>
          <CardContent className="p-6 text-meta text-muted-foreground">
            Nenhuma execução com esse Session ID entre as {todas.length} mais recentes das últimas
            48 horas.
          </CardContent>
        </Card>
      )}

      {!carregando && traces.length > 0 && (
        <>
          <Card>
            <CardContent className="p-3 flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={continuar} disabled={noFim}>
                Continuar
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => avancar('over')}
                disabled={noFim}
                aria-label="Avançar uma instrução"
              >
                <SkipForward className="h-3.5 w-3.5 mr-1" />
                Step over
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => avancar('into')}
                disabled={noFim}
                aria-label="Entrar na chamada atual"
              >
                Step into
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => avancar('out')}
                disabled={noFim}
                aria-label="Sair da chamada atual"
              >
                Step out
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setIndice(0)}>
                Reiniciar
              </Button>
              <div className="flex-1" />
              <Badge variant="outline" className="text-meta font-mono max-w-[420px] truncate">
                Sessão: {sessaoAtual || 'sem session_id'} ·{' '}
                {noFim ? 'Execução concluída' : `Passo ${indice + 1} de ${traces.length}`}
              </Badge>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-body-sm flex items-center gap-2">
                  <Bug className="h-4 w-4" />
                  Trajetória de execução
                  <Badge variant="secondary" className="text-meta ml-auto">
                    {passo?.agent_id ? `agente ${passo.agent_id.slice(0, 8)}` : 'sem agente'}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-[480px]">
                  <div className="space-y-1">
                    {traces.map((t, i) => {
                      const tipo = tipoDoEvento(t.event, t.level);
                      const atual = i === indice;
                      const bp = breakpoints.has(i + 1);
                      return (
                        <button
                          type="button"
                          key={t.id}
                          className={`w-full text-left flex items-center gap-3 p-2.5 rounded-md text-meta border cursor-pointer ${
                            atual
                              ? 'border-nexus-amber/50 bg-nexus-amber/8 ring-1 ring-nexus-amber/30'
                              : i < indice
                                ? ' border-border/30 bg-muted/20'
                                : 'border-border/20 opacity-60'
                          }`}
                          onClick={() => setIndice(i)}
                        >
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              alternarBreakpoint(i + 1);
                            }}
                            className={`h-3 w-3 rounded-full border-2 transition-all ${bp ? 'bg-nexus-red border-nexus-red' : 'border-border hover:border-nexus-red/50'}`}
                            title="Marcar breakpoint"
                            aria-label={`Breakpoint no passo ${i + 1}`}
                          />
                          <span className="font-mono text-muted-foreground w-6">{i + 1}</span>
                          <Badge
                            variant="outline"
                            className="text-meta capitalize w-20 justify-center"
                          >
                            {tipo}
                          </Badge>
                          <span className="flex-1 font-mono truncate">{nomeDoPasso(t, i + 1)}</span>
                          {t.latency_ms !== null && (
                            <span className="text-muted-foreground font-mono">
                              {Math.round(t.latency_ms)}ms
                            </span>
                          )}
                          {t.level !== 'info' && (
                            <Badge
                              className="text-meta"
                              variant={t.level === 'error' ? 'destructive' : 'secondary'}
                            >
                              {t.level}
                            </Badge>
                          )}
                          {atual && (
                            <Badge className="text-meta bg-nexus-amber/20 text-nexus-amber">
                              ⏸ aqui
                            </Badge>
                          )}
                        </button>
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
                      <Variable className="h-3 w-3 mr-1" />
                      Vars
                    </TabsTrigger>
                    <TabsTrigger value="messages" className="flex-1">
                      <MessageSquare className="h-3 w-3 mr-1" />
                      Msgs
                    </TabsTrigger>
                    <TabsTrigger value="tools" className="flex-1">
                      <Wrench className="h-3 w-3 mr-1" />
                      Tools
                    </TabsTrigger>
                  </TabsList>
                  <TabsContent
                    value="vars"
                    className="text-meta space-y-1.5 font-mono max-h-[420px] overflow-auto"
                  >
                    {variaveis.length === 0 && (
                      <div className="text-muted-foreground">Selecione um passo na trajetória.</div>
                    )}
                    {variaveis.map((v) => (
                      <div key={v.k} className="p-2 bg-muted/30 rounded flex items-center gap-2">
                        <span className="text-muted-foreground shrink-0">{v.k}:</span>
                        <span className="text-primary break-all">{v.v}</span>
                        <Badge variant="outline" className="ml-auto text-[9px] shrink-0">
                          {v.t}
                        </Badge>
                      </div>
                    ))}
                  </TabsContent>
                  <TabsContent
                    value="messages"
                    className="text-meta space-y-2 max-h-[420px] overflow-auto"
                  >
                    {!passo && (
                      <div className="text-muted-foreground">Selecione um passo na trajetória.</div>
                    )}
                    {passo && (
                      <>
                        <div className="p-2.5 bg-muted/30 rounded">
                          <Badge className="text-meta mb-1">input</Badge>
                          <pre className="whitespace-pre-wrap break-all text-meta">
                            {textoDe(passo.input)}
                          </pre>
                        </div>
                        <div className="p-2.5 bg-primary/8 rounded">
                          <Badge className="text-meta mb-1">output</Badge>
                          <pre className="whitespace-pre-wrap break-all text-meta">
                            {textoDe(passo.output)}
                          </pre>
                        </div>
                      </>
                    )}
                  </TabsContent>
                  <TabsContent
                    value="tools"
                    className="text-meta space-y-1.5 max-h-[420px] overflow-auto"
                  >
                    {ferramentas.length === 0 && (
                      <div className="text-muted-foreground flex items-center gap-2">
                        <ListTree className="h-4 w-4" />
                        Esta execução não chamou ferramentas externas.
                      </div>
                    )}
                    {ferramentas.map((t) => (
                      <div key={t.id} className="p-2 bg-muted/30 rounded font-mono text-meta">
                        {t.event} ·{' '}
                        {t.latency_ms !== null ? `${Math.round(t.latency_ms)}ms` : 'sem tempo'}
                      </div>
                    ))}
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
