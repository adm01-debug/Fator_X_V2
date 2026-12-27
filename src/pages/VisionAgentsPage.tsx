import { onActivateKey } from '@/lib/a11y';
import { useState, useRef } from 'react';
import { Eye, Upload, Image as ImageIcon, Sparkles } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/components/shared/PageHeader';
import { toast } from 'sonner';
import { analyzeImage } from '@/services/visionService';
import { imageToBase64 } from '@/services/productMockupService';

export default function VisionAgentsPage() {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [prompt, setPrompt] = useState(
    'Descreva a imagem em detalhes e extraia todo texto visível.',
  );
  const fileRef = useRef<HTMLInputElement>(null);

  const handleUpload = (selected: File) => {
    if (selected.size > 10 * 1024 * 1024) {
      toast.error('Imagem acima de 10MB');
      return;
    }
    setFile(selected);
    setImageUrl(URL.createObjectURL(selected));
    setAnalysis(null);
  };

  const analyze = async () => {
    if (!file) return;
    setLoading(true);
    try {
      // Os bytes vão no corpo: a URL `blob:` do preview só existe neste navegador.
      const result = await analyzeImage({ imageBase64: await imageToBase64(file), prompt });
      setAnalysis(result.analysis);
      toast.success('Imagem analisada');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Falha na analise da imagem');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Vision Agents"
        description="Descrição de imagens e leitura de texto por um modelo de visão (IBM Granite Vision, via HuggingFace)."
      />

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-4">
        <Card>
          <CardHeader className="pb-3 flex-row items-center justify-between">
            <CardTitle className="text-body-sm flex items-center gap-2">
              <ImageIcon className="h-4 w-4" />
              Imagem
            </CardTitle>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])}
            />
            <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
              <Upload className="h-3.5 w-3.5 mr-1" />
              Upload
            </Button>
          </CardHeader>
          <CardContent>
            {!imageUrl ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileRef.current?.click()}
                onKeyDown={onActivateKey(() => fileRef.current?.click())}
                className="aspect-video border-2 border-dashed border-border/50 rounded-md flex flex-col items-center justify-center cursor-pointer hover:border-primary/50 hover:bg-primary/5 transition-colors"
              >
                <Upload className="h-10 w-10 text-muted-foreground/40 mb-2" />
                <div className="text-body-sm text-muted-foreground">
                  Clique para escolher uma imagem
                </div>
                <div className="text-meta text-muted-foreground/70 mt-1">
                  JPG, PNG, WebP até 10MB
                </div>
              </div>
            ) : (
              <div className="relative rounded-md overflow-hidden border border-border/40">
                <img src={imageUrl} alt="Análise" className="w-full h-auto" />
              </div>
            )}
            <Textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Pergunta sobre a imagem..."
              className="mt-3 min-h-[80px]"
            />
            <Button onClick={analyze} disabled={!imageUrl || loading} className="w-full mt-3">
              <Sparkles className="h-4 w-4 mr-2" />
              {loading ? 'Analisando...' : 'Analisar com Vision'}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-body-sm flex items-center gap-2">
              <Eye className="h-4 w-4" />
              Resultado
            </CardTitle>
          </CardHeader>
          <CardContent>
            {analysis === null && (
              <div className="text-center text-body-sm text-muted-foreground py-12">
                Faça upload e analise uma imagem
              </div>
            )}
            {analysis !== null && (
              <div className="text-body-sm leading-relaxed whitespace-pre-wrap">
                {analysis || 'O modelo não devolveu texto para esta imagem.'}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
