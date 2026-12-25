/**
 * AgentCardViewer — Shows the A2A Agent Card JSON for an agent.
 * Uses agentCardService to generate the card.
 */
import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { IdCard, Copy, Check, Download } from 'lucide-react';
import {
  generateAndSaveAgentCard,
  getAgentCard,
  type AgentCard,
} from '@/services/agentCardService';
import { toast } from 'sonner';

interface Props {
  agentId: string;
  agentName: string;
}

export function AgentCardViewer({ agentId, agentName }: Props) {
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<AgentCard | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  /**
   * Etapa 166 do `docs/qa/04-PLANO.md` (achado SRV-DEAD-01, parte 4).
   *
   * Havia um `catch { generated = null; }` aqui — sem variável e sem log — que
   * engolia a falha de geração. O `catch` externo emite o toast e NUNCA era
   * alcançado, porque o interno já tinha capturado. Resultado: o diálogo "Agent
   * Card" abria vazio, sem mensagem, em três pontos de entrada
   * (`AgentCard.tsx:144`, `A2APanelPage.tsx:114`, `AgentDetailPage.tsx:147`).
   *
   * `getAgentCard` já distingue os dois casos: devolve `null` para "não
   * encontrado" (PGRST116) e lança para qualquer outro erro. Então o `catch`
   * interno era redundante — e o que ele escondia era justamente a falha real.
   */
  const carregar = async () => {
    setLoading(true);
    setErro(null);
    try {
      // Cache primeiro; sem cache, gera e grava.
      const cacheado = await getAgentCard(agentId);
      setCard(cacheado ?? (await generateAndSaveAgentCard(agentId)));
    } catch (e) {
      const motivo = e instanceof Error ? e.message : 'Erro desconhecido';
      setErro(motivo);
      setCard(null);
      toast.error('Erro ao gerar Agent Card');
    } finally {
      setLoading(false);
    }
  };

  const handleOpen = async (isOpen: boolean) => {
    setOpen(isOpen);
    if (isOpen && !card) await carregar();
  };

  const handleCopy = async () => {
    if (!card) return;
    await navigator.clipboard.writeText(JSON.stringify(card, null, 2));
    setCopied(true);
    toast.success('Agent Card copiado!');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!card) return;
    const blob = new Blob([JSON.stringify(card, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agent-card-${card.humanReadableId || agentId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5 text-meta">
          <IdCard className="h-4 w-4" className="h-3.5 w-3.5" />
          Agent Card
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <IdCard className="h-4 w-4" className="h-5 w-5" />
            Agent Card — {agentName}
            <Badge variant="outline" className="text-meta">
              A2A Protocol
            </Badge>
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
          </div>
        ) : card ? (
          <>
            <div className="flex gap-2 mb-3">
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-meta"
                onClick={handleCopy}
              >
                {copied ? <Check className="h-4 w-4" className="h-3 w-3" /> : <Copy className="h-4 w-4" className="h-3 w-3" />}
                {copied ? 'Copiado!' : 'Copiar JSON'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-meta"
                onClick={handleDownload}
              >
                <Download className="h-4 w-4" className="h-3 w-3" /> Download
              </Button>
            </div>

            {/* Summary cards */}
            <div className="grid grid-cols-3 gap-2 mb-3">
              <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-center">
                <p className="text-meta font-semibold">{card.skills.length}</p>
                <p className="text-meta text-muted-foreground">Skills</p>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-center">
                <p className="text-meta font-semibold">
                  {card.capabilities.streaming ? '✅' : '❌'}
                </p>
                <p className="text-meta text-muted-foreground">Streaming</p>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-center">
                <p className="text-meta font-semibold">v{card.capabilities.a2aVersion}</p>
                <p className="text-meta text-muted-foreground">A2A Version</p>
              </div>
            </div>

            {/* JSON viewer */}
            <div className="flex-1 overflow-auto rounded-lg border border-border bg-secondary/30 p-4">
              <pre className="text-meta font-mono text-foreground whitespace-pre-wrap break-words">
                {JSON.stringify(card, null, 2)}
              </pre>
            </div>
          </>
        ) : (
          <div className="py-12 text-center space-y-3">
            <p className="text-body-sm font-bold">Não foi possível montar o Agent Card.</p>
            {erro ? <p className="text-meta font-mono text-muted-foreground">{erro}</p> : null}
            <Button variant="outline" size="sm" onClick={carregar} disabled={loading}>
              Tentar de novo
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
