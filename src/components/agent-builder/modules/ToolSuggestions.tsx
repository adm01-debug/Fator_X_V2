import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Sparkles, Plus, Loader2, Check, X, AlertTriangle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';

/**
 * Etapa 136 do `docs/qa/04-PLANO.md` (achado UI-MOCK-01).
 *
 * Antes: `setTimeout` de 1500 ms e três ferramentas fixas, com `reason` que
 * fingia ser derivado da missão ("Baseado na sua missão de análise de dados"),
 * sob o botão "Sugerir ferramentas com IA". Nenhuma IA era chamada.
 *
 * Agora chama `skill-classify-llm` no modo `tool_suggestion` — mesma função que
 * já classifica skills: mesmo orçamento de workspace, mesmo rate limit, mesmo
 * LLM pelo provedor configurado. O servidor valida categoria e descarta
 * ferramenta repetida ou fora da lista. Vazio é resposta legítima: missão sem
 * necessidade clara não recebe sugestão inventada.
 */
interface ToolSuggestion {
  name: string;
  description: string;
  category: 'data' | 'action' | 'compute' | 'integration';
  reason: string;
}

interface Props {
  mission: string;
  /** Ferramentas que o agente já tem — não são sugeridas de novo. */
  existingToolNames?: string[];
  onAdd: (tool: ToolSuggestion) => void;
}

export function ToolSuggestions({ mission, existingToolNames = [], onAdd }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<ToolSuggestion[]>([]);
  const [consultou, setConsultou] = useState(false);

  const fetchSuggestions = async () => {
    if (!mission) {
      toast.error('Defina a missão do agente primeiro para receber sugestões.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data, error: invokeError } = await supabaseExternal.functions.invoke(
        'skill-classify-llm',
        {
          body: {
            mode: 'tool_suggestion',
            mission,
            existing_tools: existingToolNames,
          },
        },
      );
      if (invokeError) throw new Error(invokeError.message);
      const payload = data as { tools?: ToolSuggestion[]; error?: string } | null;
      if (payload?.error) throw new Error(payload.error);
      setSuggestions(Array.isArray(payload?.tools) ? payload.tools : []);
      setConsultou(true);
    } catch (err) {
      const mensagem = err instanceof Error ? err.message : 'Falha ao consultar a IA';
      logger.error('[ToolSuggestions] sugestão falhou', { mensagem });
      setError(mensagem);
    } finally {
      setLoading(false);
    }
  };

  if (suggestions.length === 0) {
    return (
      <div className="flex flex-col items-end gap-1">
        <Button
          variant="outline"
          size="sm"
          onClick={fetchSuggestions}
          disabled={loading}
          className="gap-2 border-nexus-blue/40 text-nexus-blue hover:bg-nexus-blue/10"
        >
          {loading ? (
            <Loader2 className="h-4 w-4" className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          {loading ? 'Consultando a IA…' : 'Sugerir ferramentas com IA'}
        </Button>
        {error ? (
          <span className="text-meta text-destructive flex items-center gap-1">
            <AlertTriangle className="h-4 w-4" className="h-2.5 w-2.5" /> Não foi possível sugerir: {error}
          </span>
        ) : null}
        {!error && consultou ? (
          <span className="text-meta text-muted-foreground font-mono">
            A IA não encontrou ferramenta defensável para esta missão.
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-3 animate-in fade-in slide-in-from-top-2 duration-300">
      <div className="flex items-center justify-between">
        <h4 className="text-meta font-semibold text-nexus-blue flex items-center gap-1.5 uppercase tracking-wider">
          <Sparkles className="h-4 w-4" className="h-3 w-3" /> Sugestões da IA
        </h4>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setSuggestions([])}
          className="h-6 w-6 p-0"
          aria-label="Fechar sugestões"
        >
          <X className="h-4 w-4" className="h-3 w-3" />
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-2">
        {suggestions.map((s, i) => (
          <div
            key={i}
            className="rounded-lg border border-nexus-blue/20 bg-nexus-blue/5 p-3 flex flex-col gap-2"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-body-sm font-bold text-foreground">{s.name}</span>
                <Badge variant="outline" className="text-caption h-4 uppercase">
                  {s.category}
                </Badge>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 text-meta border-nexus-blue/30 hover:bg-nexus-blue/10"
                onClick={() => {
                  onAdd(s);
                  setSuggestions((prev) => prev.filter((_, idx) => idx !== i));
                  toast.success(`Ferramenta "${s.name}" adicionada.`);
                }}
              >
                <Plus className="h-4 w-4" className="h-3 w-3" /> Adicionar
              </Button>
            </div>
            <p className="text-meta text-muted-foreground leading-relaxed">{s.description}</p>
            <div className="flex items-center gap-1.5 text-caption text-nexus-blue/70 font-medium">
              <Check className="h-4 w-4" className="h-2.5 w-2.5" /> {s.reason}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
