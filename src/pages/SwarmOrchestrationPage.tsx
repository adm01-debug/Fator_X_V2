import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { A2ARegistry } from '@/components/agents/A2ARegistry';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Network,
  Send,
  Terminal,
  Loader2,
  Play,
  Activity,
  ArrowRightLeft,
  ShieldCheck,
  Share2,
} from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from 'sonner';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { useAgents } from '@/hooks/use-data';
import { STATUS_DESCOBRIVEIS } from '@/services/agentCardService';
import {
  MAX_AGENTES_POR_TAREFA,
  enviarTarefaA2A,
  listarTarefasA2A,
} from '@/services/a2aTaskService';

const ASSISTENTE_GERAL = 'Assistente geral';

interface A2ALog {
  id: string;
  timestamp: string;
  direction: 'inbound' | 'outbound';
  type: 'task' | 'response' | 'error';
  agent: string;
  payload: unknown;
}

export default function SwarmOrchestrationPage() {
  const [logs, setLogs] = useState<A2ALog[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [escolhidos, setEscolhidos] = useState<string[]>([]);

  const agentes = useAgents();
  const disponiveis = (agentes.data ?? []).filter((a) =>
    (STATUS_DESCOBRIVEIS as readonly string[]).includes(a.status ?? ''),
  );
  const nomeDoAgente = (id: string | null) =>
    id ? ((agentes.data ?? []).find((a) => a.id === id)?.name ?? 'Agente') : ASSISTENTE_GERAL;

  // Lido uma vez por visita: o que for enviado daqui em diante aparece em "Nesta sessão".
  const historico = useQuery({
    queryKey: ['a2a-tarefas-salvas'],
    queryFn: () => listarTarefasA2A(),
    staleTime: Infinity,
    gcTime: 0,
  });

  const alternarAgente = (id: string) =>
    setEscolhidos((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length >= MAX_AGENTES_POR_TAREFA
          ? prev
          : [...prev, id],
    );

  const addLog = (log: Omit<A2ALog, 'id' | 'timestamp'>) => {
    const newLog: A2ALog = {
      ...log,
      id: crypto.randomUUID(),
      timestamp: new Date().toLocaleTimeString(),
    };
    setLogs((prev) => [...prev, newLog]);
  };

  const handleSend = async () => {
    const mensagem = input.trim();
    if (!mensagem || sending) return;

    // Uma tarefa por agente escolhido, em paralelo; sem escolha, só o assistente geral.
    const alvos: Array<string | null> = escolhidos.length > 0 ? escolhidos : [null];
    setSending(true);
    addLog({
      direction: 'outbound',
      type: 'task',
      agent: 'Você',
      payload: { tarefa: mensagem, para: alvos.map(nomeDoAgente) },
    });

    // Cada resposta entra no monitor assim que chega; a falha de um agente não derruba os outros.
    const resultados = await Promise.all(
      alvos.map(async (id) => {
        try {
          const { ok, texto } = await enviarTarefaA2A(mensagem, id ?? undefined);
          addLog({
            direction: 'inbound',
            type: ok ? 'response' : 'error',
            agent: nomeDoAgente(id),
            payload: ok ? { resposta: texto } : { erro: texto },
          });
          return ok;
        } catch (err: unknown) {
          addLog({
            direction: 'inbound',
            type: 'error',
            agent: nomeDoAgente(id),
            payload: { erro: err instanceof Error ? err.message : String(err) },
          });
          return false;
        }
      }),
    );

    const concluidas = resultados.filter(Boolean).length;
    if (concluidas === alvos.length) {
      toast.success(
        concluidas === 1 ? 'Tarefa respondida' : `${concluidas} agentes responderam`,
      );
      setInput('');
    } else {
      toast.error(`${concluidas} de ${alvos.length} respostas. Veja as falhas no monitor.`);
    }
    setSending(false);
  };

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-8 max-w-[1440px] mx-auto animate-page-enter">
      {/* Header */}
      <div className="bg-gradient-to-br from-card to-card/50 border border-border/40 p-10 rounded-[2.5rem] shadow-nexus-xl shadow-primary/5 relative overflow-hidden group">
        <div className="absolute top-0 right-0 w-96 h-96 bg-primary/[0.04] rounded-full blur-[100px] -translate-y-1/2 translate-x-1/2" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8 relative">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-7 min-w-0">
            <div className="hidden shrink-0 sm:flex h-20 w-20 rounded-3xl bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center border border-primary/20 shadow-nexus-2xl shadow-primary/10">
              <Network className="h-11 w-11 text-primary animate-float" />
            </div>
            <div className="space-y-1">
              <h1 className="text-4xl font-heading font-black text-foreground tracking-tight sm:text-5xl">
                Swarm Orchestration
              </h1>
              <p className="text-title-sm text-muted-foreground max-w-xl font-medium leading-relaxed">
                Orquestração descentralizada de agentes via protocolo A2A. Gerencie a comunicação
                inter-agente com descoberta automática.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Badge variant="outline" className="px-4 py-2 border-primary/20 bg-primary/5 gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              <span className="font-bold">A2A v0.3 Compatible</span>
            </Badge>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-8">
        {/* Left: Registry */}
        <div className="col-span-12 lg:col-span-8 space-y-8">
          <A2ARegistry />

          <Card className="nexus-card overflow-hidden">
            <CardHeader className="bg-muted/30 border-b border-border/40">
              <CardTitle className="text-body-sm flex items-center gap-2">
                <Play className="h-4 w-4 text-primary" />
                Enviar tarefa ao servidor A2A
              </CardTitle>
            </CardHeader>
            <CardContent className="p-6 space-y-3">
              <p className="text-meta text-muted-foreground">
                A mesma tarefa vai para cada agente escolhido, ao mesmo tempo (até{' '}
                {MAX_AGENTES_POR_TAREFA}). Sem escolher nenhum, responde o assistente geral.
              </p>
              {agentes.isError ? (
                <QueryErrorState
                  variant="inline"
                  error={agentes.error}
                  title="Não foi possível listar os agentes"
                  onRetry={() => void agentes.refetch()}
                />
              ) : disponiveis.length > 0 ? (
                <div className="flex flex-wrap gap-2" role="group" aria-label="Agentes que recebem">
                  {disponiveis.map((a) => {
                    const marcado = escolhidos.includes(a.id);
                    return (
                      <Button
                        key={a.id}
                        type="button"
                        size="sm"
                        variant={marcado ? 'default' : 'outline'}
                        aria-pressed={marcado}
                        disabled={
                          sending || (!marcado && escolhidos.length >= MAX_AGENTES_POR_TAREFA)
                        }
                        onClick={() => alternarAgente(a.id)}
                      >
                        {a.name}
                      </Button>
                    );
                  })}
                </div>
              ) : (
                !agentes.isLoading && (
                  <p className="text-meta text-muted-foreground">
                    Nenhum agente em teste ou produção para receber a tarefa.
                  </p>
                )
              )}
              <div className="flex gap-4">
                <Input
                  placeholder="Descreva a tarefa..."
                  className="flex-1 h-12 rounded-xl bg-background border-border/60"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                  disabled={sending}
                />
                <Button
                  onClick={handleSend}
                  disabled={sending || !input.trim()}
                  className="nexus-gradient-bg text-primary-foreground h-12 px-8 rounded-xl"
                >
                  {sending ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Send className="h-5 w-5" />
                  )}
                  <span className="ml-2 font-bold">Enviar tarefa</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: Traffic Monitor */}
        <div className="col-span-12 lg:col-span-4 space-y-6">
          <Card className="nexus-card h-full flex flex-col min-h-[600px]">
            <CardHeader className="border-b border-border/40 flex flex-row items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="h-5 w-5 text-primary" />
                <div>
                  <CardTitle className="text-title-sm">A2A Traffic Monitor</CardTitle>
                  <p className="text-meta text-muted-foreground">
                    As tarefas ficam salvas com os dados pessoais mascarados.
                  </p>
                </div>
              </div>
              <Activity className="h-4 w-4 text-nexus-emerald animate-pulse" />
            </CardHeader>
            <CardContent className="p-0 flex-1 overflow-hidden">
              <ScrollArea className="h-full max-h-[700px]">
                <div className="p-4 space-y-4">
                  {logs.length === 0 && (
                    <p className="text-meta text-muted-foreground text-center py-8">
                      Nenhuma tarefa enviada nesta sessão.
                    </p>
                  )}
                  {logs.map((log) => (
                    <div
                      key={log.id}
                      className="space-y-1.5 animate-in fade-in slide-in-from-right-2"
                    >
                      <div className="flex items-center justify-between text-meta">
                        <div className="flex items-center gap-2">
                          {log.direction === 'outbound' ? (
                            <ArrowRightLeft className="h-3 w-3 text-primary" />
                          ) : (
                            <Share2 className="h-3 w-3 text-nexus-cyan" />
                          )}
                          <span className="font-bold text-muted-foreground uppercase">
                            {log.agent}
                          </span>
                        </div>
                        <span className="text-muted-foreground/60">{log.timestamp}</span>
                      </div>
                      <div
                        className={`p-3 rounded-xl border ${
                          log.type === 'error'
                            ? 'bg-destructive/5 border-destructive/20'
                            : 'bg-muted/50 border-border/40'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <Badge
                            variant="outline"
                            className="text-[9px] uppercase tracking-tighter h-4"
                          >
                            {log.type}
                          </Badge>
                        </div>
                        <pre className="text-meta font-mono text-foreground whitespace-pre-wrap overflow-x-auto">
                          {JSON.stringify(log.payload, null, 2)}
                        </pre>
                      </div>
                    </div>
                  ))}

                  <div className="pt-4 border-t border-border/40 space-y-2">
                    <p className="text-meta font-semibold text-muted-foreground">
                      Tarefas anteriores
                    </p>
                    {historico.isLoading && (
                      <p className="text-meta text-muted-foreground">Carregando…</p>
                    )}
                    {historico.isError && (
                      <QueryErrorState
                        variant="inline"
                        error={historico.error}
                        title="Não foi possível ler o histórico"
                        onRetry={() => void historico.refetch()}
                      />
                    )}
                    {historico.data?.length === 0 && (
                      <p className="text-meta text-muted-foreground">Nenhuma tarefa salva.</p>
                    )}
                    {historico.data?.map((t) => (
                      <div key={t.id} className="rounded-xl border border-border/40 p-3 space-y-1">
                        <div className="flex items-center justify-between text-meta text-muted-foreground">
                          <span className="font-bold">{nomeDoAgente(t.agenteId)}</span>
                          <span>
                            {t.criadaEm ? new Date(t.criadaEm).toLocaleString('pt-BR') : '—'}
                          </span>
                        </div>
                        <p className="text-meta font-medium break-words">{t.pedido}</p>
                        <p
                          className={`text-meta whitespace-pre-wrap break-words ${t.ok ? 'text-muted-foreground' : 'text-destructive'}`}
                        >
                          {t.resposta || 'Sem resposta'}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </ScrollArea>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
