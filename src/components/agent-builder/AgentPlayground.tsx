import { useState, useRef, useEffect } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import { invokeLLMGateway } from '@/services/llmGatewayService';
import { useStreamingResponse } from '@/hooks/useStreamingResponse';
import {
  Send,
  MessageSquare,
  Trash2,
  Bug,
  Loader2,
  StopCircle,
  Zap,
  Clock,
  Hash,
  Activity,
  RefreshCw,
  Repeat,
  X,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { useCostEstimate } from '@/hooks/useCostEstimate';
import { CostEstimateCard } from './CostEstimateCard';
import { formatNumber } from '@/lib/format';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  metadata?: {
    model?: string;
    tokens?: { prompt: number; completion: number; total: number };
    latency_ms?: number;
    cost_usd?: number;
    provider?: string;
  };
}

export function AgentPlayground() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [debugMode, setDebugMode] = useState(false);
  const [streamMode] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const agent = useAgentBuilderStore((s) => s.agent);
  const playgroundSeed = useAgentBuilderStore((s) => s.playgroundSeed);
  const playgroundOpenSignal = useAgentBuilderStore((s) => s.playgroundOpenSignal);
  const clearPlaygroundSeed = useAgentBuilderStore((s) => s.clearPlaygroundSeed);
  const streaming = useStreamingResponse();

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, streaming.text]);

  // Consume replay seed when changed
  useEffect(() => {
    if (playgroundSeed) {
      setOpen(true);
      setInput(playgroundSeed.input);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playgroundOpenSignal]);

  const buildSystemPrompt = () => {
    const parts: string[] = [];
    if (agent.system_prompt) {
      parts.push(agent.system_prompt);
    } else {
      parts.push(`Você é ${agent.name || 'um assistente de IA'}.`);
      if (agent.mission) parts.push(`Missão: ${agent.mission}`);
      if (agent.persona) parts.push(`Persona: ${agent.persona}`);
    }
    const activeTools = agent.tools.filter((t) => t.enabled);
    if (activeTools.length > 0) {
      parts.push(`\nFerramentas disponíveis: ${activeTools.map((t) => t.name).join(', ')}`);
    }
    return parts.join('\n');
  };

  const sendMessage = async () => {
    if (!input.trim() || loading || streaming.isStreaming) return;
    const userMsg: ChatMessage = { role: 'user', content: input.trim() };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');

    const systemPrompt = buildSystemPrompt();
    const allMessages = [
      { role: 'system', content: systemPrompt },
      ...messages.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: userMsg.content },
    ];

    if (streamMode) {
      setMessages((prev) => [...prev, { role: 'assistant', content: '' }]);

      await streaming.stream(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/llm-gateway`,
        {
          model: agent.model || 'google/gemini-2.5-flash',
          messages: allMessages,
          temperature: agent.temperature ?? 0.7,
          max_tokens: agent.max_tokens ?? 4000,
          agent_id: (agent.id as string) || undefined,
        },
        {
          onComplete: (fullText) => {
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last?.role === 'assistant') {
                copy[copy.length - 1] = {
                  ...last,
                  content: fullText,
                  metadata: {
                    model: streaming.model || undefined,
                    provider: streaming.provider || undefined,
                    latency_ms: streaming.latencyMs,
                  },
                };
              }
              return copy;
            });
          },
        },
      );
    } else {
      setLoading(true);
      try {
        const data = await invokeLLMGateway({
          model: agent.model || 'google/gemini-2.5-flash',
          messages: allMessages,
          temperature: agent.temperature ?? 0.7,
          max_tokens: agent.max_tokens ?? 4000,
        });
        const res = data as Record<string, unknown>;
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant' as const,
            content: (res.content as string) || 'Sem resposta',
            metadata: {
              model: res.model as string,
              tokens: res.tokens as
                { prompt: number; completion: number; total: number } | undefined,
              latency_ms: res.latency_ms as number,
              cost_usd: res.cost_usd as number,
              provider: res.provider as string,
            },
          },
        ]);
      } catch (e) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `❌ Erro: ${e instanceof Error ? e.message : 'Falha na chamada'}`,
          },
        ]);
      } finally {
        setLoading(false);
      }
    }
  };

  // Update last message with streaming content in real-time
  useEffect(() => {
    if (streaming.text && streaming.isStreaming) {
      setMessages((prev) => {
        const copy = [...prev];
        const last = copy[copy.length - 1];
        if (last?.role === 'assistant') {
          copy[copy.length - 1] = { ...last, content: streaming.text };
        }
        return copy;
      });
    }
  }, [streaming.text, streaming.isStreaming]);

  const tokensPerSec =
    streaming.latencyMs > 0 && streaming.tokens > 0
      ? (streaming.tokens / (streaming.latencyMs / 1000)).toFixed(1)
      : null;

  const estimate = useCostEstimate({
    model: agent.model,
    systemPrompt: buildSystemPrompt(),
    userInput: input,
    maxTokens: agent.max_tokens ?? 4000,
    toolsCount: agent.tools.filter((t) => t.enabled).length,
  });

  return (
    <>
      <Button
        onClick={() => setOpen(true)}
        className="fixed bottom-6 right-6 z-50 h-12 w-12 rounded-full text-primary-foreground shadow-nexus-lg hover:opacity-90"
        size="icon"
        title="Testar Agente"
      >
        <MessageSquare className="h-5 w-5" />
      </Button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-[500px] sm:w-[550px] p-0 flex flex-col">
          <SheetHeader className="px-5 pt-5 pb-3 border-b border-border/50 shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-title-sm">{agent.avatar_emoji || '🤖'}</span>
                <div>
                  <SheetTitle className="text-body-sm font-heading font-bold text-foreground">
                    {agent.name || 'Agente'}
                  </SheetTitle>
                  <p className="text-meta text-muted-foreground">{agent.model} • Playground</p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-7"
                  onClick={() => setDebugMode(!debugMode)}
                  title="Modo de depuração"
                >
                  <Bug
                    className={`h-3.5 w-3.5 ${debugMode ? 'text-primary' : 'text-muted-foreground'}`}
                  />
                </Button>
                {streaming.isStreaming && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-7"
                    onClick={() => streaming.cancel()}
                    title="Parar geração"
                  >
                    <StopCircle className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-7"
                  onClick={() => {
                    setMessages([]);
                    streaming.reset();
                  }}
                  title="Limpar conversa"
                >
                  <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                </Button>
              </div>
            </div>
          </SheetHeader>

          {playgroundSeed && (
            <div className="px-5 py-2 bg-primary/10 border-b border-primary/30 shrink-0 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Badge className="bg-primary/20 text-primary text-meta h-5 gap-1 shrink-0">
                  <Repeat className="h-3 w-3" /> REPLAY
                </Badge>
                <p className="text-meta text-muted-foreground truncate font-mono">
                  trace {playgroundSeed.traceId.slice(0, 8)}…
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-6 shrink-0"
                onClick={clearPlaygroundSeed}
                title="Limpar replay"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}

          {debugMode && (
            <div className="px-5 py-2 bg-secondary/30 border-b border-border/50 shrink-0">
              <p className="text-meta font-mono text-muted-foreground">System Prompt:</p>
              <pre className="text-meta text-foreground font-mono whitespace-pre-wrap max-h-32 overflow-y-auto mt-1">
                {buildSystemPrompt()}
              </pre>
            </div>
          )}

          {/* ═══ Live Streaming Metrics Bar ═══ */}
          {(streaming.isStreaming || streaming.isComplete) && (
            <div className="px-5 py-2 border-b border-border/50 bg-secondary/20 shrink-0">
              <div className="flex items-center gap-3 flex-wrap">
                {streaming.isStreaming && (
                  <Badge className="bg-primary/20 text-primary text-meta h-5 animate-pulse gap-1">
                    <Activity className="h-3 w-3" />
                    STREAMING
                  </Badge>
                )}
                {streaming.isComplete && !streaming.error && (
                  <Badge className="bg-nexus-emerald/20 text-nexus-emerald text-meta h-5 gap-1">
                    <Zap className="h-3 w-3" />
                    CONCLUÍDO
                  </Badge>
                )}
                {streaming.error && (
                  <Badge variant="destructive" className="text-meta h-5">
                    ERRO
                  </Badge>
                )}
                <span className="flex items-center gap-1 text-meta text-muted-foreground">
                  <Hash className="h-3 w-3" />
                  {streaming.tokens} tokens
                </span>
                <span className="flex items-center gap-1 text-meta text-muted-foreground">
                  <Clock className="h-3 w-3" />
                  {formatNumber(streaming.latencyMs / 1000, 1)}s
                </span>
                {tokensPerSec && (
                  <span className="flex items-center gap-1 text-meta text-muted-foreground">
                    <Zap className="h-3 w-3" />
                    {tokensPerSec} tok/s
                  </span>
                )}
                {streaming.provider && (
                  <Badge variant="outline" className="text-meta h-5">
                    {streaming.provider}
                  </Badge>
                )}
                {streaming.model && (
                  <Badge variant="outline" className="text-meta h-5">
                    {streaming.model}
                  </Badge>
                )}
                {streaming.retryCount > 0 && (
                  <span className="flex items-center gap-1 text-meta text-nexus-amber">
                    <RefreshCw className="h-3 w-3" />
                    retry #{streaming.retryCount}
                  </span>
                )}
              </div>
              {streaming.error && (
                <p className="text-meta text-destructive mt-1">{streaming.error}</p>
              )}
            </div>
          )}

          <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center h-full text-center">
                <MessageSquare className="h-10 w-10 text-muted-foreground mb-3" />
                <p className="text-body-sm text-muted-foreground">
                  Envie uma mensagem para testar o agente
                </p>
              </div>
            )}
            {messages.map((msg, i) => (
              <div key={i}>
                <div
                  className={`rounded-xl p-3 text-body-sm ${
                    msg.role === 'user'
                      ? 'bg-primary/10 text-foreground ml-8'
                      : 'bg-secondary/50 text-foreground mr-4'
                  }`}
                >
                  <p className="text-meta font-medium text-muted-foreground mb-1">
                    {msg.role === 'user' ? 'Você' : agent.name || 'Assistente'}
                  </p>
                  {msg.role === 'user' ? (
                    <div className="whitespace-pre-wrap text-meta leading-relaxed">
                      {msg.content}
                    </div>
                  ) : (
                    <div className="prose prose-sm prose-invert max-w-none text-meta leading-relaxed [&_p]:mb-1.5 [&_ul]:mb-1.5 [&_ol]:mb-1.5 [&_pre]:bg-background/50 [&_pre]:rounded-md [&_pre]:p-2 [&_code]:text-meta [&_h1]:text-body-sm [&_h2]:text-meta [&_h3]:text-meta [&_li]:text-meta">
                      <ReactMarkdown>
                        {msg.content ||
                          (streaming.isStreaming && i === messages.length - 1 ? '' : '...')}
                      </ReactMarkdown>
                      {streaming.isStreaming && i === messages.length - 1 && (
                        <span className="inline-block w-2 h-4 bg-primary animate-pulse rounded-sm ml-0.5" />
                      )}
                    </div>
                  )}
                </div>
                {msg.metadata && !streaming.isStreaming && (
                  <div className="flex items-center gap-2 mt-1 ml-1">
                    {msg.metadata.model && (
                      <Badge variant="outline" className="text-meta h-4">
                        {msg.metadata.provider || msg.metadata.model}
                      </Badge>
                    )}
                    {msg.metadata.tokens && (
                      <span className="text-meta text-muted-foreground">
                        {msg.metadata.tokens.total} tokens
                      </span>
                    )}
                    {msg.metadata.latency_ms && (
                      <span className="text-meta text-muted-foreground">
                        {formatNumber(msg.metadata.latency_ms / 1000, 1)}s
                      </span>
                    )}
                    {msg.metadata.cost_usd != null && (
                      <span className="text-meta text-muted-foreground">
                        ${formatNumber(msg.metadata.cost_usd, 4)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-2 text-muted-foreground ml-1">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span className="text-meta">Pensando...</span>
              </div>
            )}
          </div>

          <div className="px-5 py-3 border-t border-border/50 shrink-0 space-y-2">
            {input.trim().length > 0 && <CostEstimateCard estimate={estimate} compact />}
            <div className="flex items-end gap-2">
              <Textarea
                placeholder="Digite sua mensagem..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                className="min-h-[40px] max-h-[120px] text-meta bg-secondary/50 border-border/50 resize-none"
                rows={1}
              />
              <Button
                size="icon"
                onClick={sendMessage}
                disabled={!input.trim() || loading || streaming.isStreaming}
                className="shrink-0 text-primary-foreground hover:opacity-90 h-10 w-10"
                aria-label="Enviar"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
