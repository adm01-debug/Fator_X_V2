import { useRef } from 'react';
import { Badge } from '@/components/ui/badge';
import { Check, Star } from 'lucide-react';
import { MODELS, formatContextWindow, formatInputPer1M } from '../wizardConstants';
import { QUICK_AGENT_TEMPLATES, type QuickAgentType } from '@/data/quickAgentTemplates';
import type { QuickAgentForm } from '@/lib/validations/quickAgentSchema';
import { useFieldHighlight, FIELD_HIGHLIGHT_CLS } from './useFieldHighlight';

interface Props {
  form: QuickAgentForm;
  errors: Partial<Record<keyof QuickAgentForm, string>>;
  update: <K extends keyof QuickAgentForm>(key: K, value: QuickAgentForm[K]) => void;
  highlightField?: keyof QuickAgentForm;
}

export function StepQuickModel({ form, errors, update, highlightField }: Props) {
  const gridRef = useRef<HTMLDivElement>(null);
  const pulsing = useFieldHighlight(gridRef, highlightField === 'model');

  const recommended = form.type
    ? QUICK_AGENT_TEMPLATES[form.type as QuickAgentType]?.recommendedModel
    : null;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-title-sm font-heading font-semibold text-foreground">Modelo base</h2>
        <p className="text-body-sm text-muted-foreground">
          Escolha o LLM. Marcamos com ⭐ o recomendado para o tipo selecionado.
        </p>
      </div>

      <div
        ref={gridRef}
        className={`grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-lg p-2 ${pulsing ? FIELD_HIGHLIGHT_CLS : ''}`}
      >
        {MODELS.map((m) => {
          const selected = form.model === m.id;
          const isRecommended = recommended === m.id;
          const contextLabel = formatContextWindow(m.contextWindow);
          const priceLabel = formatInputPer1M(m.inputPer1M);
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => update('model', m.id)}
              className={` text-left transition-all relative ${
                selected ? 'ring-2 ring-primary bg-primary/5' : 'hover:bg-secondary/60'
              }`}
            >
              <div className="flex items-center justify-between mb-2 gap-2">
                <span className="font-semibold text-body-sm text-foreground flex items-center gap-1.5">
                  {isRecommended && (
                    <Star className="h-3.5 w-3.5 fill-nexus-amber text-nexus-amber" />
                  )}
                  {m.name}
                </span>
                <Badge variant="outline" className="text-meta">
                  {m.provider}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-3 text-meta text-muted-foreground">
                <span>
                  Custo: <strong className="text-foreground">{m.cost}</strong>
                </span>
                <span>
                  Velocidade: <strong className="text-foreground">{m.speed}</strong>
                </span>
                <span>
                  Qualidade: <strong className="text-foreground">{m.quality}</strong>
                </span>
<<<<<<< HEAD
                {contextLabel && (
                  <span>
                    Contexto: <strong className="text-foreground">{contextLabel}</strong>
                  </span>
                )}
                {priceLabel && (
                  <span>
                    Entrada: <strong className="text-foreground">{priceLabel}</strong>/1M
                  </span>
                )}
=======
>>>>>>> 822493b62 (feat(design): unifica os cartoes de numero das paginas e paineis no MetricCard (E062-E064))
              </div>
              {selected && <Check className="h-4 w-4 text-primary absolute top-3 right-3" />}
            </button>
          );
        })}
      </div>

      {errors.model && <p className="text-meta text-destructive">{errors.model}</p>}
    </div>
  );
}
