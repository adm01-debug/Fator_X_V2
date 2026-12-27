import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Code2, Copy, Send, Loader2, CheckCircle2, XCircle, Globe } from 'lucide-react';
import { toast } from 'sonner';
import { toastError } from '@/lib/feedback';
import {
  buildWidgetEmbedSnippet,
  sendWidgetChatMessage,
  checkWidgetEndpointAvailable,
} from '@/services/widgetService';

interface WebWidgetPanelProps {
  agentId?: string;
  agentName?: string;
}

export function WebWidgetPanel({ agentId: initialAgentId, agentName }: WebWidgetPanelProps) {
  const [agentId, setAgentId] = useState(initialAgentId ?? '');
  const [testMessage, setTestMessage] = useState('Olá, esta é uma mensagem de teste do widget.');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatReply, setChatReply] = useState<string | null>(null);
  const [pingLoading, setPingLoading] = useState(false);
  const [pingResult, setPingResult] = useState<boolean | null>(null);

  const snippet = agentId ? buildWidgetEmbedSnippet(agentId) : null;

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copiado`);
    } catch {
      toast.error('Falha ao copiar');
    }
  };

  const handlePing = async () => {
    if (!agentId.trim()) {
      toast.error('Informe o agent_id');
      return;
    }
    setPingLoading(true);
    setPingResult(null);
    try {
      const ok = await checkWidgetEndpointAvailable(agentId.trim());
      setPingResult(ok);
      toast[ok ? 'success' : 'error'](
        ok ? 'Endpoint widget disponível' : 'Endpoint widget indisponível',
      );
    } finally {
      setPingLoading(false);
    }
  };

  const handleTestChat = async () => {
    if (!agentId.trim() || !testMessage.trim()) {
      toast.error('agent_id e mensagem são obrigatórios');
      return;
    }
    setChatLoading(true);
    setChatReply(null);
    try {
      const result = await sendWidgetChatMessage({
        agent_id: agentId.trim(),
        message: testMessage.trim(),
      });
      setChatReply(result.reply ?? JSON.stringify(result));
      toast.success('Resposta recebida');
    } catch (e) {
      toastError('chat de teste', e);
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <Card className="bg-card border-border">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-title-sm">
          <Globe className="h-4 w-4 text-primary" />
          Web Widget Embed
          {agentName && (
            <Badge variant="outline" className="text-meta border-border">
              {agentName}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="widget-agent-id">Agent ID</Label>
          <div className="flex gap-2">
            <Input
              id="widget-agent-id"
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              placeholder="uuid do agente"
              className="bg-background border-border font-mono text-meta"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={handlePing}
              disabled={pingLoading || !agentId.trim()}
              className="border-border gap-1.5 shrink-0"
            >
              {pingLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : pingResult === true ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-nexus-emerald" />
              ) : pingResult === false ? (
                <XCircle className="h-3.5 w-3.5 text-destructive" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Ping
            </Button>
          </div>
        </div>

        {snippet && (
          <>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-2">
                  <Code2 className="h-3.5 w-3.5" /> Snippet HTML
                </Label>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleCopy(snippet.htmlSnippet, 'Snippet')}
                  className="h-6 text-meta gap-1"
                >
                  <Copy className="h-3 w-3" /> Copiar
                </Button>
              </div>
              <pre className="p-3 rounded-lg bg-background border border-border text-meta font-mono text-foreground/80 overflow-x-auto">
                {snippet.htmlSnippet}
              </pre>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Script URL</Label>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleCopy(snippet.scriptUrl, 'URL')}
                  className="h-6 text-meta gap-1"
                >
                  <Copy className="h-3 w-3" /> Copiar
                </Button>
              </div>
              <code className="block p-2 rounded bg-background border border-border text-meta font-mono text-muted-foreground break-all">
                {snippet.scriptUrl}
              </code>
            </div>

            <div className="pt-3 border-t border-border space-y-2">
              <Label htmlFor="widget-test-msg">Testar chat do widget</Label>
              <Textarea
                id="widget-test-msg"
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                rows={2}
                className="bg-background border-border text-meta resize-none"
              />
              <Button
                onClick={handleTestChat}
                disabled={chatLoading}
                size="sm"
                className="bg-primary hover:bg-primary/90 text-foreground gap-1.5"
              >
                {chatLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Enviar Teste
              </Button>

              {chatReply && (
                <div className="mt-3 p-3 rounded-lg bg-background border border-primary/30">
                  <p className="text-meta text-primary uppercase tracking-wider mb-1">
                    Resposta do Agent
                  </p>
                  <p className="text-meta text-foreground/90 whitespace-pre-wrap">{chatReply}</p>
                </div>
              )}
            </div>
          </>
        )}

        {!snippet && (
          <p className="text-meta text-muted-foreground italic">
            Informe o Agent ID acima para gerar o snippet de embed e testar o widget.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
