import { useState } from 'react';
import { PageHeader } from '@/components/shared/PageHeader';
import { InfoHint } from '@/components/shared/InfoHint';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Mic,
  Volume2,
  FileText,
  ImageIcon,
  PackageOpen,
  Loader2,
  Download,
  Play,
  Copy,
  CheckCircle,
  MessageSquare,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { useRetryAction } from '@/hooks/useRetryAction';
import {
  baixarComoBase64,
  categorias,
  pedidoAudio,
  pedidoClassificacao,
  pedidoImagem,
  pedidoMockup,
  pedidoOcr,
  pedidoTts,
  type PedidoEdge,
} from '@/lib/aiStudio/contratoEdge';
import { AtaPanel } from '@/components/ai-studio/AtaPanel';
import { LlmPlaygroundTab } from '@/components/ai-studio/LlmPlaygroundTab';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyData = Record<string, any>;

type ToolResult = { data: AnyData | null; loading: boolean; error: string | null };

function useEdgeFunction() {
  const [result, setResult] = useState<ToolResult>({ data: null, loading: false, error: null });
  // Chamada de IA falha por soluço transitória do provedor com frequência: sem
  // retry cada falha dessas virava erro na tela. O hook já aplica política com
  // backoff e circuit breaker por serviço.
  const { execute, loading } = useRetryAction(
    async (fnName: string, body: AnyData) => {
      const { data, error } = await supabaseExternal.functions.invoke(fnName, { body });
      if (error) throw error;
      return data;
    },
    {
      policy: 'api_call',
      serviceName: 'ai-studio-edge',
      operationName: 'ai-studio',
      showErrorToast: false,
      showSuccessToast: false,
    },
  );

  const invoke = async (fnName: string, body: AnyData) => {
    setResult({ data: null, loading: true, error: null });
    try {
      const data = await execute(fnName, body);
      if (data === null) throw new Error('Não foi possível concluir após as tentativas.');
      if (data instanceof Blob) {
        // TTS responde com o áudio binário direto, não com JSON.
        const buf = new Uint8Array(await data.arrayBuffer());
        let bin = '';
        for (let i = 0; i < buf.length; i += 0x8000)
          bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        const base64 = btoa(bin);
        const resultado = {
          audio_base64: base64,
          mime: data.type || 'audio/wav',
          bytes: buf.length,
        };
        setResult({ data: resultado, loading: false, error: null });
        return resultado;
      }
      setResult({ data, loading: false, error: null });
      return data;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido';
      setResult({ data: null, loading: false, error: msg });
      toast.error('Erro', { description: msg });
      return null;
    }
  };
  // Envia já no contrato da edge (a tela pede URL, a edge espera o arquivo).
  const enviar = async (pedido: PedidoEdge) => invoke(pedido.fn, pedido.body);
  const limpar = () => setResult({ data: null, loading: false, error: null });
  return { ...result, loading: result.loading || loading, enviar, limpar, erro: result.error };
}

const ROTULO_SENTIMENTO: Record<string, string> = {
  urgent: 'Urgente',
  negative: 'Negativo',
  positive: 'Positivo',
  neutral: 'Neutro',
};

function AudioTranscribeTab() {
  const { data, loading: transcrevendo, enviar, erro } = useEdgeFunction();
  const classificacao = useEdgeFunction();
  const loading = transcrevendo || classificacao.loading;
  const [audioUrl, setAudioUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const enviarAudio = async (acao: string) => {
    if (!audioUrl.trim()) {
      toast.error('URL do áudio é obrigatória');
      return;
    }
    setAviso(null);
    classificacao.limpar();
    try {
      const { base64 } = await baixarComoBase64(audioUrl);
      const transcricao = await enviar(pedidoAudio(acao, base64));
      if (acao !== 'classify' || !transcricao) return;
      if (!transcricao.text) {
        setAviso('Nada foi transcrito: não há texto para classificar.');
        return;
      }
      await classificacao.enviar(pedidoClassificacao(String(transcricao.text)));
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Falha ao carregar o áudio');
    }
  };
  const handleTranscribe = () => void enviarAudio('transcribe');
  const copyText = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>URL do Áudio</Label>
            <Input
              placeholder="https://example.com/audio.mp3"
              value={audioUrl}
              onChange={(e) => setAudioUrl(e.target.value)}
            />
            <p className="text-meta text-muted-foreground">Suporta MP3, WAV, FLAC, OGG</p>
          </div>
          <div className="flex gap-2">
            <Button onClick={handleTranscribe} disabled={loading} className="flex-1">
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <Mic className="h-4 w-4 mr-2" />
              )}
              Transcrever (Whisper)
            </Button>
            <Button
              onClick={() => void enviarAudio('classify')}
              disabled={loading}
              variant="outline"
              title="Transcreve e depois classifica o texto por sentimento e urgência"
            >
              Transcrever e classificar
            </Button>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-4 min-h-[200px]">
          <div className="flex items-center justify-between mb-2">
            <Label className="text-meta text-muted-foreground">Resultado</Label>
            {data && (
              <Button
                variant="ghost"
                size="sm"
                className="h-6 text-meta"
                onClick={() => copyText(JSON.stringify(data, null, 2))}
              >
                {copied ? (
                  <CheckCircle className="h-3 w-3 mr-1" />
                ) : (
                  <Copy className="h-3 w-3 mr-1" />
                )}
                {copied ? 'Copiado' : 'Copiar'}
              </Button>
            )}
          </div>
          {(aviso || erro || classificacao.erro) && (
            <p role="alert" className="text-body-sm text-destructive mb-2">
              {aviso || erro || classificacao.erro}
            </p>
          )}
          {loading && (
            <div className="flex items-center justify-center h-32">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}
          {data && !loading && (
            <div className="space-y-2">
              {data.text && (
                <div className="p-3 rounded bg-background border text-body-sm whitespace-pre-wrap">
                  {String(data.text)}
                </div>
              )}
              {data.text && <AtaPanel key={String(data.text)} transcricao={String(data.text)} />}
              {classificacao.data?.sentiment && (
                <div className="space-y-1">
                  {categorias([classificacao.data.sentiment]).map((c, i) => (
                    <div key={i} className="flex items-center justify-between text-body-sm">
                      <span>Sentimento: {ROTULO_SENTIMENTO[c.label] ?? c.label}</span>
                      <Badge variant="outline">{(c.score * 100).toFixed(1)}%</Badge>
                    </div>
                  ))}
                </div>
              )}
              {data.reason && (
                <p className="text-body-sm text-muted-foreground">{String(data.reason)}</p>
              )}
              {data.latency_ms && (
                <p className="text-meta text-muted-foreground">
                  Latência: {String(data.latency_ms)}ms
                </p>
              )}
            </div>
          )}
          {!data && !loading && (
            <p className="text-body-sm text-muted-foreground text-center mt-8">
              Resultado aparecerá aqui
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function TextToSpeechTab() {
  const { data, loading, enviar, erro } = useEdgeFunction();
  const [text, setText] = useState('');
  const [language, setLanguage] = useState('pt');
  const handleSynthesize = async () => {
    if (!text.trim()) {
      toast.error('Texto é obrigatório');
      return;
    }
    const result = await enviar(pedidoTts(text, language));
    if (result?.audio_base64) toast.success('Áudio gerado!');
  };
  const playAudio = () => {
    if (!data?.audio_base64) return;
    // A CSP de produção (`media-src 'self' blob: https:`) bloqueia áudio em `data:`.
    const bytes = Uint8Array.from(atob(String(data.audio_base64)), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
    const audio = new Audio(url);
    audio.onended = () => URL.revokeObjectURL(url);
    void audio.play().catch(() => toast.error('Não foi possível tocar o áudio'));
  };
  const downloadAudio = () => {
    if (!data?.audio_base64) return;
    const l = document.createElement('a');
    l.href = `data:audio/wav;base64,${data.audio_base64}`;
    l.download = 'tts.wav';
    l.click();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Texto</Label>
            <Textarea
              placeholder="Digite o texto..."
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={6}
            />
          </div>
          <div className="space-y-2">
            <Label>Idioma</Label>
            <Select value={language} onValueChange={setLanguage}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pt">🇧🇷 Português</SelectItem>
                <SelectItem value="en">🇺🇸 English</SelectItem>
                <SelectItem value="es">🇪🇸 Español</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={handleSynthesize} disabled={loading} className="w-full">
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <Volume2 className="h-4 w-4 mr-2" />
            )}
            Gerar Áudio
          </Button>
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-4 min-h-[200px] flex flex-col items-center justify-center gap-4">
          {erro && (
            <p role="alert" className="text-body-sm text-destructive">
              {erro}
            </p>
          )}
          {loading && <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />}
          {data?.audio_base64 && !loading && (
            <>
              <Volume2 className="h-12 w-12 text-primary" />
              <p className="text-body-sm font-medium">Áudio gerado!</p>
              <div className="flex gap-2">
                <Button onClick={playAudio} size="sm">
                  <Play className="h-3.5 w-3.5 mr-1" /> Play
                </Button>
                <Button onClick={downloadAudio} size="sm" variant="outline">
                  <Download className="h-3.5 w-3.5 mr-1" /> Download
                </Button>
              </div>
            </>
          )}
          {!data && !loading && (
            <p className="text-body-sm text-muted-foreground">Áudio aparecerá aqui</p>
          )}
        </div>
      </div>
    </div>
  );
}

function DocOCRTab() {
  const { data, loading, enviar, erro } = useEdgeFunction();
  const [imageUrl, setImageUrl] = useState('');
  const [mode, setMode] = useState('ocr');
  const [aviso, setAviso] = useState<string | null>(null);
  const handleProcess = async () => {
    if (!imageUrl.trim()) {
      toast.error('URL obrigatória');
      return;
    }
    setAviso(null);
    try {
      const { base64 } = await baixarComoBase64(imageUrl);
      await enviar(pedidoOcr(mode, base64));
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Falha ao carregar a imagem');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>URL da Imagem/Documento</Label>
            <Input
              placeholder="https://example.com/doc.png"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label>Modo</Label>
            <Select value={mode} onValueChange={setMode}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ocr">📄 OCR</SelectItem>
                <SelectItem value="describe">📊 VDU (descrição)</SelectItem>
                <SelectItem value="table_extract">📋 Tabelas</SelectItem>
                <SelectItem value="extract_fields">🧩 Campos</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => void handleProcess()} disabled={loading} className="w-full">
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <FileText className="h-4 w-4 mr-2" />
            )}
            Processar
          </Button>
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-4 min-h-[200px] overflow-auto max-h-[400px]">
          {(aviso || erro) && (
            <p role="alert" className="text-body-sm text-destructive mb-2">
              {aviso || erro}
            </p>
          )}
          {loading && (
            <div className="flex items-center justify-center h-32">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}
          {data && !loading && (
            <pre className="text-body-sm whitespace-pre-wrap bg-background p-3 rounded border">
              {data.text ? String(data.text) : JSON.stringify(data, null, 2)}
            </pre>
          )}
          {!data && !loading && (
            <p className="text-body-sm text-muted-foreground text-center mt-8">
              Resultado aparecerá aqui
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function ImageAnalysisTab() {
  const { data, loading, enviar, erro } = useEdgeFunction();
  const [imageUrl, setImageUrl] = useState('');
  const [action, setAction] = useState('classify');
  const [aviso, setAviso] = useState<string | null>(null);
  // A edge devolve o resultado cru; a tela lê a lista de labels dele.
  const resultado = (data?.result ?? data) as AnyData | null;
  const handleAnalyze = async () => {
    if (!imageUrl.trim()) {
      toast.error('URL obrigatória');
      return;
    }
    setAviso(null);
    try {
      const { base64 } = await baixarComoBase64(imageUrl);
      await enviar(pedidoImagem(action, base64));
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Falha ao carregar a imagem');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>URL da Imagem</Label>
            <Input
              placeholder="https://example.com/image.jpg"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label>Ação</Label>
            <Select value={action} onValueChange={setAction}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="classify">🏷️ Classificar</SelectItem>
                <SelectItem value="detect_objects">🔍 Detectar Objetos</SelectItem>
                <SelectItem value="nsfw_check">🛡️ NSFW Check</SelectItem>
                <SelectItem value="remove_bg">✂️ Remover Fundo</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => void handleAnalyze()} disabled={loading} className="w-full">
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <ImageIcon className="h-4 w-4 mr-2" />
            )}
            Analisar
          </Button>
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-4 min-h-[200px] overflow-auto max-h-[400px]">
          {(aviso || erro) && (
            <p role="alert" className="text-body-sm text-destructive mb-2">
              {aviso || erro}
            </p>
          )}
          {loading && (
            <div className="flex items-center justify-center h-32">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}
          {resultado && !loading && (
            <div className="space-y-2">
              {Array.isArray(resultado.labels ?? resultado.segments) && (
                <div className="space-y-1">
                  {categorias(resultado.labels ?? resultado.segments).map((l, i) => (
                    <div key={i} className="flex items-center justify-between text-body-sm">
                      <span>{l.label}</span>
                      <Badge variant="outline">{(l.score * 100).toFixed(1)}%</Badge>
                    </div>
                  ))}
                </div>
              )}
              {Array.isArray(resultado.result) && (
                <div className="space-y-1">
                  {categorias(resultado.result).map((l, i) => (
                    <div key={i} className="flex items-center justify-between text-body-sm">
                      <span>{l.label}</span>
                      <Badge variant="outline">{(l.score * 100).toFixed(1)}%</Badge>
                    </div>
                  ))}
                </div>
              )}
              {typeof resultado.analysis === 'string' && resultado.analysis && (
                <div className="p-3 rounded bg-background border text-body-sm whitespace-pre-wrap">
                  {resultado.analysis}
                </div>
              )}
              {resultado.is_nsfw !== undefined && (
                <div className="p-3 rounded bg-background border">
                  <p className="font-medium text-body-sm">
                    {resultado.is_nsfw ? '⚠️ NSFW' : '✅ Seguro'}
                  </p>
                </div>
              )}
              {resultado.image_base64 && (
                <img
                  src={`data:image/png;base64,${String(resultado.image_base64)}`}
                  alt="Resultado"
                  className="rounded max-w-full"
                />
              )}
              {!resultado.labels &&
                !resultado.segments &&
                !resultado.analysis &&
                !resultado.is_nsfw &&
                !resultado.image_base64 && (
                  <pre className="text-meta whitespace-pre-wrap">
                    {JSON.stringify(resultado, null, 2)}
                  </pre>
                )}
            </div>
          )}
          {!data && !loading && (
            <p className="text-body-sm text-muted-foreground text-center mt-8">
              Resultado aparecerá aqui
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function ProductMockupTab() {
  const { data, loading, enviar, erro } = useEdgeFunction();
  const [imageUrl, setImageUrl] = useState('');
  const [action, setAction] = useState('generate_mockup');
  const [prompt, setPrompt] = useState('');
  const [nome, setNome] = useState('');
  const [camposExtras, setCamposExtras] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const handleProcess = async () => {
    if (!imageUrl.trim()) {
      toast.error('URL obrigatória');
      return;
    }
    if (action === 'inpaint' && (!prompt.trim() || !camposExtras.trim())) {
      toast.error('Inpaint precisa do prompt e da máscara (PNG em base64 ou URL)');
      return;
    }
    if (action === 'extract_fields' && !camposExtras.trim()) {
      toast.error('Informe os campos separados por vírgula');
      return;
    }
    setAviso(null);
    try {
      const { base64 } = await baixarComoBase64(imageUrl);
      if (action === 'inpaint') {
        const mascara = await baixarComoBase64(camposExtras);
        await enviar({
          fn: 'product-mockup',
          body: {
            action,
            image_base64: base64,
            mask_base64: mascara.base64,
            prompt: prompt.trim(),
          },
        });
        return;
      }
      await enviar(
        pedidoMockup(action, base64, {
          prompt: prompt.trim() || undefined,
          nome: nome.trim() || undefined,
        }),
      );
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Falha ao carregar a imagem');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>URL da Imagem</Label>
            <Input
              placeholder="https://example.com/product.jpg"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label>Ação</Label>
            <Select value={action} onValueChange={setAction}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="generate_mockup">🎨 Mockup</SelectItem>
                <SelectItem value="upscale">🔍 Upscale</SelectItem>
                <SelectItem value="inpaint">✏️ Inpaint</SelectItem>
                <SelectItem value="segment">✂️ Segmentar</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {action === 'generate_mockup' && (
            <div className="space-y-2">
              <Label>Nome do produto (opcional)</Label>
              <Input
                placeholder="Caneca personalizada"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
              />
            </div>
          )}
          {(action === 'generate_mockup' || action === 'inpaint') && (
            <div className="space-y-2">
              <Label>Prompt</Label>
              <Textarea
                placeholder="Descrição do cenário..."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={3}
              />
            </div>
          )}
          {action === 'inpaint' && (
            <div className="space-y-2">
              <Label>Máscara (URL do PNG)</Label>
              <Input
                placeholder="https://example.com/mask.png"
                value={camposExtras}
                onChange={(e) => setCamposExtras(e.target.value)}
              />
            </div>
          )}
          <Button onClick={() => void handleProcess()} disabled={loading} className="w-full">
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <PackageOpen className="h-4 w-4 mr-2" />
            )}
            Processar
          </Button>
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-4 min-h-[200px] flex flex-col items-center justify-center">
          {(aviso || erro) && (
            <p role="alert" className="text-body-sm text-destructive mb-2">
              {aviso || erro}
            </p>
          )}
          {loading && <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />}
          {data?.image_base64 && !loading && (
            <div className="space-y-3 w-full">
              <img
                src={`data:image/png;base64,${data.image_base64}`}
                alt="Resultado"
                className="rounded max-w-full mx-auto"
              />
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => {
                  const l = document.createElement('a');
                  l.href = `data:image/png;base64,${data.image_base64}`;
                  l.download = 'mockup.png';
                  l.click();
                }}
              >
                <Download className="h-3.5 w-3.5 mr-1" /> Download
              </Button>
            </div>
          )}
          {data && !data.image_base64 && !loading && (
            <pre className="text-meta whitespace-pre-wrap">{JSON.stringify(data, null, 2)}</pre>
          )}
          {!data && !loading && (
            <p className="text-body-sm text-muted-foreground">Resultado aparecerá aqui</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AIStudioPage() {
  const [activeTab, setActiveTab] = useState('audio');
  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="AI Studio"
        description="Ferramentas de IA — Áudio, Visão, OCR, Geração de Imagens e Playground LLM"
        gradient={false}
      />
      <InfoHint title="O que é o AI Studio?">
        O AI Studio reúne todas as ferramentas de IA: transcrição (Whisper), text-to-speech, OCR,
        análise de imagens, mockups de produtos e um playground de LLM. O playground e a ata usam o
        gateway de LLM e consomem créditos de IA.
      </InfoHint>
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="bg-secondary/50 border border-border/50 flex-wrap h-auto gap-1 p-1">
          <TabsTrigger value="audio" className="text-meta gap-1.5">
            <Mic className="h-3.5 w-3.5" /> Transcrição
          </TabsTrigger>
          <TabsTrigger value="tts" className="text-meta gap-1.5">
            <Volume2 className="h-3.5 w-3.5" /> TTS
          </TabsTrigger>
          <TabsTrigger value="ocr" className="text-meta gap-1.5">
            <FileText className="h-3.5 w-3.5" /> OCR
          </TabsTrigger>
          <TabsTrigger value="image" className="text-meta gap-1.5">
            <ImageIcon className="h-3.5 w-3.5" /> Imagem
          </TabsTrigger>
          <TabsTrigger value="mockup" className="text-meta gap-1.5">
            <PackageOpen className="h-3.5 w-3.5" /> Mockup
          </TabsTrigger>
          <TabsTrigger value="llm" className="text-meta gap-1.5">
            <MessageSquare className="h-3.5 w-3.5" /> LLM
          </TabsTrigger>
        </TabsList>
        <TabsContent value="audio" className="mt-4">
          <AudioTranscribeTab />
        </TabsContent>
        <TabsContent value="tts" className="mt-4">
          <TextToSpeechTab />
        </TabsContent>
        <TabsContent value="ocr" className="mt-4">
          <DocOCRTab />
        </TabsContent>
        <TabsContent value="image" className="mt-4">
          <ImageAnalysisTab />
        </TabsContent>
        <TabsContent value="mockup" className="mt-4">
          <ProductMockupTab />
        </TabsContent>
        <TabsContent value="llm" className="mt-4">
          <LlmPlaygroundTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
