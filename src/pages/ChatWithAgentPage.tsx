/**
 * ChatWithAgentPage — interface tipo WhatsApp para conversar com agentes.
 * Persistência em nuvem (chat_threads/chat_messages, RLS por dono), com:
 *  - histórico multi-dispositivo e sem teto de 50 mensagens
 *  - migração única e idempotente do histórico legado em localStorage
 *  - cancel-on-switch (evita resposta cair no agente errado)
 *  - retry inline em falhas
 *  - agrupamento por dia
 *  - atalhos Cmd/Ctrl+K (buscar), Cmd/Ctrl+L (limpar), Esc (voltar mobile)
 *  - offline detection
 *  - exports .txt / .md / .json com timestamps ISO
 *  - modo compacto ≥1440px
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageHeader } from '@/components/shared/PageHeader';
import { useAgents } from '@/hooks/use-data';
import { useStreamingResponse } from '@/hooks/useStreamingResponse';
import {
  AgentListPane,
  type ChatAgentSummary,
  type ConversationPreview,
} from '@/components/chat/AgentListPane';
import { ChatHeader } from '@/components/chat/ChatHeader';
import { ChatBackground } from '@/components/chat/ChatBackground';
import { MessageBubble, type ChatMessage } from '@/components/chat/MessageBubble';
import { TypingIndicator } from '@/components/chat/TypingIndicator';
import { ChatComposer, type PendingAttachment } from '@/components/chat/ChatComposer';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { EmptyChatState } from '@/components/chat/EmptyChatState';
import { DaySeparator } from '@/components/chat/DaySeparator';
import { ClearChatDialog } from '@/components/chat/ClearChatDialog';
import { ScrollToBottomButton } from '@/components/chat/ScrollToBottomButton';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';
import { buildEdgeUrl } from '@/lib/edgeUrl';
import { parametrosDoModelo, promptDeSistema } from '@/lib/execucaoDoAgente';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import {
  appendMessage,
  clearThread,
  deleteMessagesAfter,
  fetchMessages,
  fetchThreadPreviews,
  getOrCreateThread,
  markMessageFailed,
  migrateLegacyLocalHistory,
} from '@/services/chatThreadService';

const TYPING_DELAY_MS = 400;
/** Id do banco. O id provisório da tela (`newId`) não é UUID e não existe em `chat_messages`. */
const ID_DO_BANCO = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function newId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function sameDay(a: number, b: number): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

function useOnline(): boolean {
  const [online, setOnline] = useState<boolean>(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export default function ChatWithAgentPage() {
  const { agentId: routeAgentId } = useParams<{ agentId?: string }>();
  const navigate = useNavigate();
  const { data: rawAgents, isLoading } = useAgents();
  const online = useOnline();

  const agents = useMemo<ChatAgentSummary[]>(
    () =>
      (rawAgents ?? []).map((a) => ({
        id: a.id,
        name: a.name ?? 'Agente',
        avatar_emoji: a.avatar_emoji,
        status: a.status,
        mission: a.mission,
        updated_at: a.updated_at,
        model: a.model,
        persona: a.persona,
        reasoning: a.reasoning,
        config: a.config as Record<string, unknown> | null,
      })),
    [rawAgents],
  );

  const [activeId, setActiveId] = useState<string | null>(routeAgentId ?? null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [previews, setPreviews] = useState<Record<string, ConversationPreview>>({});
  const [confirmClear, setConfirmClear] = useState(false);
  const [showTyping, setShowTyping] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [erroDaConversa, setErroDaConversa] = useState<unknown>(null);
  const [recarga, setRecarga] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const activeIdRef = useRef<string | null>(activeId);
  activeIdRef.current = activeId;
  /** Último id persistido da thread ativa — vira o `parent_id` da próxima mensagem. */
  const lastPersistedIdRef = useRef<string | null>(null);

  const { text: streamText, isStreaming, stream, cancel } = useStreamingResponse();

  // Auto-seleciona o primeiro agente só na entrada: depois disso, ficar sem conversa aberta é
  // escolha de quem tocou em Voltar (ou Esc) para ver a lista.
  const jaAbriuConversaRef = useRef(false);
  useEffect(() => {
    if (activeId) {
      jaAbriuConversaRef.current = true;
      return;
    }
    if (!jaAbriuConversaRef.current && agents.length > 0) {
      const first = agents[0].id;
      setActiveId(first);
      navigate(`/chat/${first}`, { replace: true });
    }
  }, [activeId, agents, navigate]);

  // Sincroniza URL ↔ activeId
  useEffect(() => {
    if (routeAgentId && routeAgentId !== activeId) {
      setActiveId(routeAgentId);
    }
  }, [routeAgentId, activeId]);

  // Ao trocar de agente: cancela stream em curso e recarrega histórico da nuvem.
  // `cancelled` protege contra troca rápida de agente enquanto o fetch está no ar.
  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      setThreadId(null);
      lastPersistedIdRef.current = null;
      return;
    }
    if (isStreaming) cancel();
    setMessages([]);
    setThreadId(null);
    setErroDaConversa(null);
    lastPersistedIdRef.current = null;

    let cancelled = false;
    void (async () => {
      const thread = await getOrCreateThread(activeId);
      if (cancelled || activeIdRef.current !== activeId) return;
      if (!thread) {
        setErroDaConversa(new Error('A conversa com este agente não abriu.'));
        return;
      }
      try {
        const history = await fetchMessages(thread.id);
        if (cancelled || activeIdRef.current !== activeId) return;
        setMessages(history);
        lastPersistedIdRef.current = history.length ? history[history.length - 1].id : null;
        // Só libera o envio com o histórico na tela: sem ele a pergunta sairia sem contexto.
        setThreadId(thread.id);
      } catch (e) {
        if (!cancelled && activeIdRef.current === activeId) setErroDaConversa(e);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, recarga]);

  // Migra histórico legado do localStorage e popula as prévias da lista lateral.
  useEffect(() => {
    if (!agents.length) return;
    let cancelled = false;
    void (async () => {
      const imported = await migrateLegacyLocalHistory(agents.map((a) => a.id));
      if (cancelled) return;
      if (imported > 0) {
        toast.success(`${imported} mensagens do histórico local migradas para a nuvem.`);
      }
      const previewMap = await fetchThreadPreviews();
      if (cancelled) return;
      const map: Record<string, ConversationPreview> = {};
      for (const [agentId, p] of Object.entries(previewMap)) {
        map[agentId] = { lastMessage: p.lastMessage, lastAt: p.lastAt, unread: 0 };
      }
      setPreviews(map);
    })();
    return () => {
      cancelled = true;
    };
  }, [agents]);

  // Auto scroll (só se usuário já está no fim)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (atBottom) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      setUnreadCount(0);
    } else {
      setUnreadCount((c) => c + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length]);

  // Detecta se o usuário está próximo do fim para exibir FAB
  useEffect(() => {
    const el = scrollAreaRef.current?.querySelector(
      '[data-radix-scroll-area-viewport]',
    ) as HTMLElement | null;
    if (!el) return;
    function onScroll() {
      if (!el) return;
      const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
      const near = dist < 80;
      setAtBottom(near);
      if (near) setUnreadCount(0);
    }
    el.addEventListener('scroll', onScroll);
    onScroll();
    return () => el.removeEventListener('scroll', onScroll);
  }, [activeId]);

  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    setUnreadCount(0);
  }, []);

  // Delay do "digitando…" para evitar flicker
  useEffect(() => {
    if (!isStreaming) {
      setShowTyping(false);
      return;
    }
    if (streamText) {
      setShowTyping(false);
      return;
    }
    const t = setTimeout(() => setShowTyping(true), TYPING_DELAY_MS);
    return () => clearTimeout(t);
  }, [isStreaming, streamText]);

  const activeAgent = useMemo(
    () => agents.find((a) => a.id === activeId) ?? null,
    [agents, activeId],
  );

  const handleSelect = useCallback(
    (id: string) => {
      setActiveId(id);
      navigate(`/chat/${id}`);
    },
    [navigate],
  );

  const runStream = useCallback(
    async (
      agent: ChatAgentSummary,
      activeThreadId: string,
      nextMsgs: ChatMessage[],
      userMsg: ChatMessage,
    ) => {
      const payload = {
        model: agent.model ?? 'google/gemini-2.5-flash',
        messages: [
          { role: 'system', content: promptDeSistema(agent) },
          ...nextMsgs.filter((m) => !m.failed).map((m) => ({ role: m.role, content: m.content })),
        ],
        agent_id: agent.id,
        // O gateway só grava o ciclo de vida em `sessions`/`session_traces` quando
        // recebe `session_id` (o `user_id` ele extrai do JWT). Sem isto, todo o
        // tráfego de /chat ficava invisível para a observabilidade. A thread
        // persistida é o identificador natural e estável desta conversa.
        session_id: activeThreadId,
        ...parametrosDoModelo(agent.config),
      };

      const startedAt = Date.now();

      await stream(buildEdgeUrl('llm-gateway'), payload, {
        onComplete: (fullText) => {
          // Descarta se o usuário trocou de agente durante o stream
          if (activeIdRef.current !== agent.id) return;
          const timestamp = Date.now();
          const tempId = newId();
          setMessages((prev) => [
            ...prev.map((m) =>
              m.id === userMsg.id ? { ...m, delivered: true, read: true, failed: false } : m,
            ),
            { id: tempId, role: 'assistant', content: fullText, timestamp },
          ]);
          setPreviews((p) => ({
            ...p,
            [agent.id]: { lastMessage: fullText.slice(0, 80), lastAt: timestamp, unread: 0 },
          }));

          // Persiste fora do reducer: efeitos colaterais dentro de setState
          // rodam duas vezes em StrictMode e duplicariam a linha no banco.
          void (async () => {
            const persistedId = await appendMessage({
              threadId: activeThreadId,
              parentId: lastPersistedIdRef.current,
              role: 'assistant',
              content: fullText,
              model: agent.model ?? null,
              latencyMs: timestamp - startedAt,
            });
            if (!persistedId) {
              toast.warning('A resposta não foi salva no histórico desta conversa.');
              return;
            }
            lastPersistedIdRef.current = persistedId;
            setMessages((prev) =>
              prev.map((m) => (m.id === tempId ? { ...m, id: persistedId } : m)),
            );
          })();
        },
        onError: (err) => {
          toast.error(`Falha ao responder: ${err}`);
          setMessages((prev) =>
            prev.map((m) => (m.id === userMsg.id ? { ...m, failed: true } : m)),
          );
          void markMessageFailed(userMsg.id, true);
        },
      });
    },
    [stream],
  );

  const handleSend = useCallback(
    async (text: string, files?: PendingAttachment[]) => {
      if (!activeAgent) return;
      if (!online) {
        toast.error('Sem conexão.');
        return;
      }
      if (!threadId) {
        toast.error('Conversa ainda carregando, tente novamente.');
        return;
      }

      const timestamp = Date.now();
      const tempId = newId();
      const attachments = (files ?? []).map((f) => ({
        name: f.file.name,
        size: f.file.size,
        mime: f.file.type || 'application/octet-stream',
      }));
      const optimistic: ChatMessage = {
        id: tempId,
        role: 'user',
        content: text,
        timestamp,
        attachments,
      };
      setMessages((prev) => [...prev, optimistic]);
      setPreviews((p) => ({
        ...p,
        [activeAgent.id]: {
          lastMessage: attachments.length > 0 ? `📎 ${attachments[0].name}` : text.slice(0, 80),
          lastAt: timestamp,
          unread: 0,
        },
      }));

      // Upload dos anexos ANTES de persistir, para gravar o storagePath real.
      const uploaded: Array<{ name: string; size: number; mime: string; storagePath: string }> = [];
      if (attachments.length > 0) {
        const { data: user } = await supabaseExternal.auth.getUser();
        const userId = user.user?.id;
        for (let i = 0; i < (files ?? []).length; i++) {
          const f = (files ?? [])[i];
          const storagePath = `${userId ?? 'anon'}/${tempId}/${i}-${f.file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          const up = await supabaseExternal.storage
            .from('chat-attachments')
            .upload(storagePath, f.file, {
              contentType: f.file.type || 'application/octet-stream',
              upsert: false,
            });
          if (up.error) {
            toast.error(`Falha ao enviar ${f.file.name}.`);
            setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, failed: true } : m)));
            return;
          }
          uploaded.push({ ...attachments[i], storagePath });
        }
      }

      const persistedId = await appendMessage({
        threadId,
        parentId: lastPersistedIdRef.current,
        role: 'user',
        content: text,
        attachments: uploaded,
      });

      // Troca o id otimista pelo id real para que o retry e o encadeamento
      // de `parent_id` apontem para a linha que existe no banco.
      const userMsg: ChatMessage = {
        ...optimistic,
        id: persistedId ?? tempId,
        attachments: uploaded.length > 0 ? uploaded : optimistic.attachments,
      };
      if (!persistedId) {
        // Sem a pergunta gravada, a resposta seria paga e sumiria no próximo carregamento.
        toast.error('Sua mensagem não foi enviada. Toque em tentar novamente.');
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId ? { ...userMsg, failed: true } : m)),
        );
        return;
      }
      lastPersistedIdRef.current = persistedId;
      setMessages((prev) => prev.map((m) => (m.id === tempId ? userMsg : m)));

      await runStream(activeAgent, threadId, [...messages, userMsg], userMsg);
    },
    [activeAgent, messages, online, runStream, threadId],
  );

  const handleRetry = useCallback(
    async (msgId: string) => {
      if (!activeAgent || isStreaming || !threadId) return;
      const target = messages.find((m) => m.id === msgId);
      if (!target || target.role !== 'user') return;

      if (!ID_DO_BANCO.test(msgId)) {
        // A pergunta nunca chegou ao banco: grava agora, no fim da conversa, e só então responde.
        if (target.attachments?.some((a) => !a.storagePath)) {
          toast.error('O anexo não foi enviado. Anexe o arquivo e mande a mensagem de novo.');
          return;
        }
        const persistedId = await appendMessage({
          threadId,
          parentId: lastPersistedIdRef.current,
          role: 'user',
          content: target.content,
          attachments: target.attachments,
        });
        if (!persistedId) {
          toast.error('Sua mensagem ainda não foi enviada. Tente de novo em instantes.');
          return;
        }
        lastPersistedIdRef.current = persistedId;
        const gravada: ChatMessage = { ...target, id: persistedId, failed: false };
        const conversa = [...messages.filter((m) => m.id !== msgId), gravada];
        setMessages(conversa);
        await runStream(activeAgent, threadId, conversa, gravada);
        return;
      }

      // Descarta o que veio depois da mensagem alvo (respostas quebradas),
      // no estado local e no banco, antes de reexecutar o stream.
      const idx = messages.findIndex((m) => m.id === msgId);
      const upTo = messages
        .slice(0, idx + 1)
        .map((m) => (m.id === msgId ? { ...m, failed: false } : m));
      setMessages(upTo);
      lastPersistedIdRef.current = msgId;

      const limpou = await deleteMessagesAfter(threadId, msgId);
      const desmarcou = await markMessageFailed(msgId, false);
      if (!limpou || !desmarcou) {
        toast.warning('O histórico salvo não foi atualizado com esta nova tentativa.');
      }
      await runStream(activeAgent, threadId, upTo, { ...target, failed: false });
    },
    [activeAgent, isStreaming, messages, runStream, threadId],
  );

  const handleClear = useCallback(async () => {
    if (!activeAgent || !threadId) return;
    setConfirmClear(false);
    if (!(await clearThread(threadId))) {
      toast.error('Não foi possível limpar a conversa. O histórico continua salvo.');
      return;
    }
    setPreviews((p) => ({
      ...p,
      [activeAgent.id]: { lastMessage: undefined, lastAt: undefined, unread: 0 },
    }));
    // Trocou de agente enquanto apagava: as mensagens na tela já são de outra conversa.
    if (activeIdRef.current === activeAgent.id) {
      setMessages([]);
      lastPersistedIdRef.current = null;
    }
    toast.success('Conversa limpa.');
  }, [activeAgent, threadId]);

  const exportAs = useCallback(
    (fmt: 'txt' | 'md' | 'json') => {
      if (!activeAgent) return;
      const stamp = Date.now();
      const safeName = activeAgent.name.replace(/\s+/g, '-').toLowerCase();
      let content = '';
      let mime = 'text/plain;charset=utf-8';
      if (fmt === 'json') {
        content = JSON.stringify(
          { agent: activeAgent.name, exported_at: new Date().toISOString(), messages },
          null,
          2,
        );
        mime = 'application/json';
      } else if (fmt === 'md') {
        const header = `# Conversa com ${activeAgent.name}\n\n_Exportado em ${new Date().toISOString()}_\n\n---\n\n`;
        content =
          header +
          messages
            .map(
              (m) =>
                `**${m.role === 'user' ? 'Você' : activeAgent.name}** — \`${new Date(m.timestamp).toISOString()}\`\n\n${m.content}\n`,
            )
            .join('\n---\n\n');
        mime = 'text/markdown;charset=utf-8';
      } else {
        content = messages
          .map(
            (m) =>
              `[${new Date(m.timestamp).toISOString()}] ${m.role === 'user' ? 'Você' : activeAgent.name}: ${m.content}`,
          )
          .join('\n\n');
      }
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `conversa-${safeName}-${stamp}.${fmt}`;
      a.click();
      URL.revokeObjectURL(url);
    },
    [activeAgent, messages],
  );

  // Atalhos globais Cmd/Ctrl+L (limpar), Esc (voltar mobile)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key.toLowerCase() === 'l' && activeAgent) {
        e.preventDefault();
        setConfirmClear(true);
      }
      if (e.key === 'Escape' && activeAgent && window.matchMedia('(max-width: 767px)').matches) {
        setActiveId(null);
        navigate('/chat');
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeAgent, navigate]);

  // Agrupamento por dia
  const messagesWithSeparators = useMemo(() => {
    const out: Array<{ type: 'sep'; ts: number; key: string } | { type: 'msg'; msg: ChatMessage }> =
      [];
    let lastTs = 0;
    for (const m of messages) {
      if (!lastTs || !sameDay(lastTs, m.timestamp)) {
        out.push({ type: 'sep', ts: m.timestamp, key: `sep-${m.timestamp}` });
      }
      out.push({ type: 'msg', msg: m });
      lastTs = m.timestamp;
    }
    return out;
  }, [messages]);

  return (
    <div className="chat-fill flex h-full min-h-0 flex-col p-6 sm:p-8 lg:p-10 max-w-[1400px] mx-auto w-full animate-page-enter">
      <PageHeader
        title="Conversar com Agentes"
        description="Envie mensagens diretas aos seus agentes com respostas em tempo real."
      />

      <div className="flex-1 min-h-0 rounded-2xl overflow-hidden border border-border/60 bg-card/30 backdrop-blur-sm shadow-nexus-lg flex">
        <div className={activeAgent ? 'hidden md:flex' : 'flex flex-1 md:flex-none'}>
          <AgentListPane
            agents={agents}
            loading={isLoading}
            activeId={activeId}
            onSelect={handleSelect}
            previews={previews}
          />
        </div>

        <section className="flex-1 flex flex-col relative min-w-0">
          {activeAgent ? (
            <>
              <ChatHeader
                agent={activeAgent}
                onBack={() => {
                  setActiveId(null);
                  navigate('/chat');
                }}
                onClear={() => setConfirmClear(true)}
                onOpenDetails={() => navigate(`/agents/${activeAgent.id}`)}
                onExport={(fmt) => exportAs(fmt ?? 'txt')}
                typing={isStreaming && !streamText && showTyping}
              />

              {/* Menu extra de exportação */}
              <div className="hidden">
                <DropdownMenu>
                  <DropdownMenuTrigger />
                  <DropdownMenuContent>
                    <DropdownMenuItem onSelect={() => exportAs('txt')}>
                      Exportar .txt
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => exportAs('md')}>
                      Exportar .md
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => exportAs('json')}>
                      Exportar .json
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              <div className="flex-1 relative overflow-hidden">
                <ChatBackground />
                <ScrollArea className="h-full" ref={scrollAreaRef}>
                  <div
                    ref={scrollRef}
                    role="log"
                    aria-live="polite"
                    aria-atomic="false"
                    aria-label={`Conversa com ${activeAgent.name}`}
                    className="relative flex flex-col gap-2.5 px-4 py-4 md:px-6 mx-auto w-full 2xl:max-w-[820px]"
                  >
                    {erroDaConversa ? (
                      <QueryErrorState
                        error={erroDaConversa}
                        title="Não foi possível carregar a conversa"
                        onRetry={() => setRecarga((n) => n + 1)}
                      />
                    ) : !threadId ? (
                      <p className="mx-auto my-8 text-body-sm text-muted-foreground">
                        Carregando conversa…
                      </p>
                    ) : messages.length === 0 && !isStreaming ? (
                      <div className="mx-auto my-8 max-w-md rounded-xl bg-muted/50 backdrop-blur-sm border border-border/50 px-4 py-3 text-center text-body-sm text-muted-foreground">
                        Diga olá para{' '}
                        <span className="text-foreground font-medium">{activeAgent.name}</span> ✨
                      </div>
                    ) : (
                      messagesWithSeparators.map((item) =>
                        item.type === 'sep' ? (
                          <DaySeparator key={item.key} timestamp={item.ts} />
                        ) : (
                          <MessageBubble
                            key={item.msg.id}
                            message={item.msg}
                            onRetry={handleRetry}
                          />
                        ),
                      )
                    )}

                    {isStreaming &&
                      (streamText ? (
                        <MessageBubble
                          message={{
                            id: 'streaming',
                            role: 'assistant',
                            content: streamText,
                            timestamp: Date.now(),
                          }}
                          streaming
                        />
                      ) : showTyping ? (
                        <div className="flex justify-start">
                          <TypingIndicator />
                        </div>
                      ) : null)}
                  </div>
                </ScrollArea>
                <ScrollToBottomButton
                  visible={!atBottom}
                  onClick={scrollToBottom}
                  unread={unreadCount}
                />
              </div>

              <ChatComposer
                disabled={!activeAgent}
                streaming={isStreaming}
                offline={!online}
                onSend={handleSend}
                onCancel={cancel}
                placeholder={`Mensagem para ${activeAgent.name}…`}
              />
            </>
          ) : (
            <div className="flex-1 relative flex">
              <ChatBackground />
              <EmptyChatState />
            </div>
          )}
        </section>
      </div>

      {activeAgent && (
        <ClearChatDialog
          open={confirmClear}
          agentName={activeAgent.name}
          onOpenChange={setConfirmClear}
          onConfirm={handleClear}
        />
      )}
    </div>
  );
}
