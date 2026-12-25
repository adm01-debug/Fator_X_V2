/**
 * AssistenteAgent — componente comum do "Assistente" (ESPEC §6).
 *
 * É o mesmo painel que toda tela dos sistemas do ecossistema embute para falar
 * com um agente do Fator X. Não carrega prompt, não escolhe provedor e não
 * executa nada: manda contexto + pedido para a porta `agent-invoke` e mostra a
 * resposta. Ação com efeito real continua sendo botão do sistema de origem,
 * com aprovação humana.
 */
import { useCallback, useRef, useState } from 'react';
import { AlertCircle, Loader2, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { AgentInvokeError, invokeAgente, type ContextoAgente } from '@/lib/agentInvoke';

interface AssistenteAgentProps {
  /** id (uuid) ou nome do agente publicado. */
  agente: string;
  /** slug do sistema de origem, ex.: "zapp-web". */
  sistemaOrigem: string;
  /** Dados da tela que o agente deve considerar (cliente, etapa, valores…). */
  contexto?: ContextoAgente;
  titulo?: string;
  placeholder?: string;
  className?: string;
}

interface Turno {
  papel: 'colaborador' | 'agente';
  texto: string;
}

export function AssistenteAgent({
  agente,
  sistemaOrigem,
  contexto,
  titulo = 'Assistente',
  placeholder = 'Pergunte ao agente sobre esta tela…',
  className,
}: AssistenteAgentProps) {
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [custo, setCusto] = useState<number | null>(null);
  const listaRef = useRef<HTMLDivElement>(null);

  const enviar = useCallback(async () => {
    const mensagem = texto.trim();
    if (!mensagem || enviando) return;
    setTexto('');
    setErro(null);
    setEnviando(true);
    setTurnos((prev) => [...prev, { papel: 'colaborador', texto: mensagem }]);

    try {
      const resultado = await invokeAgente({
        agente,
        sistema_origem: sistemaOrigem,
        contexto,
        mensagem,
      });
      setTurnos((prev) => [...prev, { papel: 'agente', texto: resultado.resposta }]);
      setCusto(resultado.custo.usd);
    } catch (error) {
      const detalhe =
        error instanceof AgentInvokeError
          ? error.message
          : 'Não foi possível falar com o agente agora.';
      setErro(detalhe);
      setTurnos((prev) => prev.slice(0, -1));
      setTexto(mensagem);
    } finally {
      setEnviando(false);
      queueMicrotask(() => listaRef.current?.scrollTo({ top: listaRef.current.scrollHeight }));
    }
  }, [agente, contexto, enviando, sistemaOrigem, texto]);

  return (
    <div className={cn('flex h-full min-h-0 flex-col rounded-lg border bg-card', className)}>
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4" className="h-4 w-4 text-primary" />
          <span className="text-body-sm font-medium">{titulo}</span>
          <Badge variant="outline" className="text-meta">
            {sistemaOrigem}
          </Badge>
        </div>
        {custo !== null && custo > 0 && (
          <span className="text-meta text-muted-foreground">US$ {custo.toFixed(4)}</span>
        )}
      </div>

      <div ref={listaRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {turnos.length === 0 && (
          <div className="flex items-start gap-2 rounded-md bg-muted/50 p-3 text-meta text-muted-foreground">
            <ShieldCheck className="h-4 w-4" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              O agente só sugere. Nenhuma ação é executada por aqui — quem aplica é a tela de
              origem, com sua aprovação.
            </span>
          </div>
        )}
        {turnos.map((turno, indice) => (
          <div
            key={indice}
            className={cn(
              'max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-body-sm',
              turno.papel === 'colaborador'
                ? 'ml-auto bg-primary text-primary-foreground'
                : 'bg-muted',
            )}
          >
            {turno.texto}
          </div>
        ))}
        {enviando && (
          <div className="flex items-center gap-2 text-meta text-muted-foreground">
            <Loader2 className="h-4 w-4" className="h-3 w-3 animate-spin" /> consultando…
          </div>
        )}
      </div>

      {erro && (
        <div className="flex items-start gap-2 border-t bg-destructive/10 px-4 py-2 text-meta text-destructive">
          <AlertCircle className="h-4 w-4" className="mt-0.5 h-3 w-3 shrink-0" />
          <span>{erro}</span>
        </div>
      )}

      <div className="flex items-end gap-2 border-t p-3">
        <Textarea
          value={texto}
          onChange={(evento) => setTexto(evento.target.value)}
          onKeyDown={(evento) => {
            if (evento.key === 'Enter' && !evento.shiftKey) {
              evento.preventDefault();
              void enviar();
            }
          }}
          placeholder={placeholder}
          rows={2}
          maxLength={4000}
          className="min-h-[44px] resize-none text-body-sm"
        />
        <Button size="icon" onClick={() => void enviar()} disabled={enviando || !texto.trim()}>
          <Send className="h-4 w-4" />
          <span className="sr-only">Enviar</span>
        </Button>
      </div>
    </div>
  );
}
