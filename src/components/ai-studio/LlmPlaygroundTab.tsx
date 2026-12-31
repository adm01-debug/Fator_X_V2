import { useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { MODELO_PADRAO, usePerguntaLlm } from '@/lib/aiStudio/llm';

const MODELOS = [
  { id: MODELO_PADRAO, nome: 'Padrão da plataforma' },
  { id: 'gpt-4o', nome: 'GPT-4o' },
  { id: 'gpt-4o-mini', nome: 'GPT-4o mini' },
  { id: 'claude-sonnet-4-6', nome: 'Claude Sonnet 4.6' },
  { id: 'gemini-2.5-pro', nome: 'Gemini 2.5 Pro' },
];

export function LlmPlaygroundTab() {
  const [model, setModel] = useState(MODELO_PADRAO);
  const [system, setSystem] = useState('');
  const [prompt, setPrompt] = useState('');
  const [temperature, setTemperature] = useState('0.7');

  const { data: resposta, loading, erro, perguntar } = usePerguntaLlm();
  const enviar = () => {
    // Campo vazio não é zero: `Number('')` devolveria 0.
    const t = temperature.trim() ? Number(temperature) : NaN;
    void perguntar({
      prompt: prompt.trim(),
      system,
      model,
      temperature: Number.isFinite(t) ? Math.min(2, Math.max(0, t)) : 0.7,
    });
  };

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="llm-model">Modelo</Label>
          <Select value={model} onValueChange={setModel}>
            <SelectTrigger id="llm-model">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MODELOS.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-meta text-muted-foreground">
            Sem chave do provedor no workspace, quem responde é o modelo padrão. O modelo usado
            aparece junto da resposta.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="llm-system">Instrução de sistema (opcional)</Label>
          <Textarea
            id="llm-system"
            rows={3}
            value={system}
            onChange={(e) => setSystem(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="llm-prompt">Mensagem</Label>
          <Textarea
            id="llm-prompt"
            rows={6}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="llm-temperature">Temperatura (0 a 2)</Label>
          <Input
            id="llm-temperature"
            type="number"
            min={0}
            max={2}
            step={0.1}
            value={temperature}
            onChange={(e) => setTemperature(e.target.value)}
          />
        </div>
        <Button onClick={enviar} disabled={loading || !prompt.trim()} className="w-full">
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
          ) : (
            <Send className="h-4 w-4 mr-2" />
          )}
          Enviar ao modelo
        </Button>
      </div>
      <div className="rounded-lg border border-border bg-muted/30 p-4 min-h-[200px] overflow-auto">
        {loading ? (
          <div className="flex items-center justify-center h-32">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : erro ? (
          <p role="alert" className="text-body-sm text-destructive">
            {erro}
          </p>
        ) : resposta ? (
          <div className="space-y-2">
            <div className="p-3 rounded bg-background border text-body-sm whitespace-pre-wrap">
              {resposta.content}
            </div>
            <p className="text-meta text-muted-foreground">
              {[
                resposta.model,
                resposta.tokens?.total != null && `${resposta.tokens.total} tokens`,
                resposta.cost_usd != null && `US$ ${resposta.cost_usd.toFixed(6)}`,
                resposta.latency_ms != null && `${resposta.latency_ms} ms`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        ) : (
          <p className="text-body-sm text-muted-foreground text-center mt-8">
            A resposta aparecerá aqui
          </p>
        )}
      </div>
    </div>
  );
}
