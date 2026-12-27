/**
 * WhatsAppSendDialog — Send outbound WhatsApp messages from deployments.
 * Uses whatsappOutboundService for multi-provider support.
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
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { MessageSquare, Send, Loader2, CheckCircle2 } from 'lucide-react';
import {
  sendWhatsAppMessage,
  sendWhatsAppToGroup,
  sendWhatsAppImage,
  sendWhatsAppDocument,
  sendWhatsAppTemplate,
} from '@/services/whatsappOutboundService';
import { toast } from 'sonner';

type Conteudo = 'texto' | 'imagem' | 'documento' | 'template';

export function WhatsAppSendDialog() {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'contact' | 'group'>('contact');
  const [conteudo, setConteudo] = useState<Conteudo>('texto');
  const [mediaUrl, setMediaUrl] = useState('');
  const [filename, setFilename] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [templateParams, setTemplateParams] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const textoValido = conteudo !== 'texto' || text.trim().length > 0;
  const mediaValida = conteudo === 'texto' || mediaUrl.trim().length > 0;
  const templateValido = conteudo !== 'template' || templateName.trim().length > 0;
  const podeEnviar =
    phone.trim().length > 0 &&
    (conteudo === 'template' ? templateValido : textoValido && mediaValida);

  const handleSend = async () => {
    if (!podeEnviar) return;
    setSending(true);
    try {
      let result;
      if (mode === 'group') {
        result = await sendWhatsAppToGroup(phone.trim(), text);
      } else if (conteudo === 'imagem') {
        result = await sendWhatsAppImage(phone, mediaUrl.trim(), text.trim() || undefined);
      } else if (conteudo === 'documento') {
        result = await sendWhatsAppDocument(
          phone,
          mediaUrl.trim(),
          filename.trim() || undefined,
          text.trim() || undefined,
        );
      } else if (conteudo === 'template') {
        result = await sendWhatsAppTemplate(
          phone,
          templateName.trim(),
          templateParams
            .split('\n')
            .map((p) => p.trim())
            .filter((p) => p.length > 0),
        );
      } else {
        result = await sendWhatsAppMessage({ to: phone, text });
      }
      if (!result.ok) {
        toast.error(`Erro: ${result.error ?? 'Falha ao enviar'}`);
        return;
      }
      setSent(true);
      toast.success(mode === 'group' ? 'Mensagem enviada ao grupo!' : 'Mensagem enviada!');
      setTimeout(() => {
        setSent(false);
        setPhone('');
        setText('');
        setMediaUrl('');
        setFilename('');
        setTemplateName('');
        setTemplateParams('');
        setConteudo('texto');
        setOpen(false);
      }, 1500);
    } catch (e) {
      toast.error(`Erro: ${e instanceof Error ? e.message : 'Falha ao enviar'}`);
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5 text-meta">
          <MessageSquare className="h-3.5 w-3.5" />
          Enviar WhatsApp
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-nexus-emerald" />
            Enviar Mensagem WhatsApp
            <Badge variant="outline" className="text-meta">
              Multi-provider
            </Badge>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex gap-1.5" role="radiogroup" aria-label="Destino da mensagem">
            <Button
              type="button"
              size="sm"
              role="radio"
              aria-checked={mode === 'contact'}
              variant={mode === 'contact' ? 'default' : 'outline'}
              className="text-meta"
              onClick={() => setMode('contact')}
            >
              Contato
            </Button>
            <Button
              type="button"
              size="sm"
              role="radio"
              aria-checked={mode === 'group'}
              variant={mode === 'group' ? 'default' : 'outline'}
              className="text-meta"
              onClick={() => {
                setMode('group');
                // Grupo é só texto: mídia/template escolhidos antes seriam descartados no envio.
                setConteudo('texto');
              }}
            >
              Grupo de trabalho
            </Button>
          </div>

          {mode === 'group' && (
            <p className="text-meta text-muted-foreground">
              Grupos de trabalho são entregues pelo Zapp Web V2 (provider Evolution). Texto apenas.
            </p>
          )}

          {mode === 'contact' && (
            <div className="flex gap-1.5" role="radiogroup" aria-label="Tipo de conteúdo">
              {(['texto', 'imagem', 'documento', 'template'] as const).map((c) => (
                <Button
                  key={c}
                  type="button"
                  size="sm"
                  role="radio"
                  aria-checked={conteudo === c}
                  variant={conteudo === c ? 'default' : 'outline'}
                  className="text-meta capitalize"
                  onClick={() => setConteudo(c)}
                >
                  {c}
                </Button>
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="whatsapp-phone" className="text-meta font-medium text-muted-foreground">
              {mode === 'group' ? 'Grupo do Zapp (JID)' : 'Número (E.164)'}
            </label>
            <Input
              id="whatsapp-phone"
              placeholder={mode === 'group' ? '5511999999999-1234567890@g.us' : '+5511999887766'}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="text-body-sm"
            />
          </div>

          {conteudo !== 'texto' && (
            <div className="space-y-1.5">
              <label
                htmlFor="whatsapp-media"
                className="text-meta font-medium text-muted-foreground"
              >
                {conteudo === 'imagem' ? 'URL pública da imagem' : 'URL pública do documento'}
              </label>
              <Input
                id="whatsapp-media"
                placeholder={
                  conteudo === 'imagem'
                    ? 'https://exemplo.com/foto.png'
                    : 'https://exemplo.com/proposta.pdf'
                }
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                className="text-body-sm"
              />
            </div>
          )}

          {conteudo === 'documento' && (
            <div className="space-y-1.5">
              <label
                htmlFor="whatsapp-filename"
                className="text-meta font-medium text-muted-foreground"
              >
                Nome exibido do arquivo
              </label>
              <Input
                id="whatsapp-filename"
                placeholder="proposta-comercial.pdf"
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                className="text-body-sm"
              />
            </div>
          )}

          {conteudo === 'template' && (
            <>
              <p className="text-meta text-muted-foreground">
                Template aprovado só é entregue pelo provedor Meta. Nos demais provedores a edge
                recusa o envio com <code>template_requer_meta</code>.
              </p>
              <div className="space-y-1.5">
                <label
                  htmlFor="whatsapp-template-name"
                  className="text-meta font-medium text-muted-foreground"
                >
                  Nome do template aprovado
                </label>
                <Input
                  id="whatsapp-template-name"
                  placeholder="proposta_comercial_v1"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  className="text-body-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="whatsapp-template-params"
                  className="text-meta font-medium text-muted-foreground"
                >
                  Variáveis do corpo (uma por linha, na ordem)
                </label>
                <Textarea
                  id="whatsapp-template-params"
                  placeholder={'Joaquim\nPromo Brindes\nproposta-2026.pdf'}
                  value={templateParams}
                  onChange={(e) => setTemplateParams(e.target.value)}
                  className="text-body-sm min-h-[60px]"
                />
              </div>
            </>
          )}

          {conteudo !== 'template' && (
            <div className="space-y-1.5">
              <label
                htmlFor="whatsapp-message"
                className="text-meta font-medium text-muted-foreground"
              >
                {conteudo === 'texto' ? 'Mensagem' : 'Legenda'}
              </label>
              <Textarea
                id="whatsapp-message"
                placeholder={conteudo === 'texto' ? 'Digite sua mensagem...' : 'Legenda (opcional)'}
                value={text}
                onChange={(e) => setText(e.target.value)}
                className="text-body-sm min-h-[80px]"
              />
            </div>
          )}

          <Button className="w-full gap-2" onClick={handleSend} disabled={sending || !podeEnviar}>
            {sent ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            {sent ? 'Enviado!' : sending ? 'Enviando...' : 'Enviar Mensagem'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
