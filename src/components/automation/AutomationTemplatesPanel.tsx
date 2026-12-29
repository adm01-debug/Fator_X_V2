import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LayoutTemplate, ArrowRight, Download, Loader2, ExternalLink, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import {
  BUILTIN_TEMPLATES,
  listTemplates,
  instalarReceita,
  type AutomationTemplate,
} from '@/services/automationTemplateService';

type Receita = Omit<AutomationTemplate, 'id' | 'installs' | 'rating' | 'created_at' | 'updated_at'>;

// Tabelas que este banco realmente tem (src/integrations/supabase/types.ts).
const TABELAS_DO_BANCO = new Set(['agents']);

const DIFFICULTY_COLORS: Record<string, string> = {
  beginner: 'bg-nexus-emerald/20 text-nexus-emerald',
  intermediate: 'bg-nexus-amber/20 text-nexus-amber',
  advanced: 'bg-destructive/20 text-destructive',
};

function ehDoCatalogo(tpl: AutomationTemplate | Receita): tpl is AutomationTemplate {
  return typeof (tpl as AutomationTemplate).id === 'string' && (tpl as AutomationTemplate).id.length > 0;
}

function comoReceita(tpl: AutomationTemplate | Receita): Receita {
  return tpl as Receita;
}

export function AutomationTemplatesPanel() {
  const navigate = useNavigate();
  const [dbTemplates, setDbTemplates] = useState<AutomationTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [erroCatalogo, setErroCatalogo] = useState<string | null>(null);
  const [instalando, setInstalando] = useState<string | null>(null);
  const [instalados, setInstalados] = useState<Set<string>>(new Set());

  const carregar = useCallback(async () => {
    setLoading(true);
    setErroCatalogo(null);
    try {
      const doBanco = await listTemplates();
      setDbTemplates(doBanco);
    } catch (e) {
      setErroCatalogo(e instanceof Error ? e.message : 'Falha ao carregar os templates salvos');
      setDbTemplates([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const templates: (AutomationTemplate | Receita)[] =
    dbTemplates.length > 0 ? dbTemplates : BUILTIN_TEMPLATES;

  const usar = async (tpl: AutomationTemplate | Receita) => {
    const chave = tpl.slug;
    setInstalando(chave);
    try {
      const resultado = await instalarReceita(comoReceita(tpl), ehDoCatalogo(tpl) ? tpl.id : undefined);
      setInstalados((antes) => new Set(antes).add(chave));
      toast.success('Template instalado: workflow criado como rascunho.', {
        action: { label: 'Abrir automaÃƒÂ§ÃƒÂµes', onClick: () => navigate('/workflows') },
      });
      if (dbTemplates.length === 0) void carregar();
      return resultado;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'NÃƒÂ£o foi possÃƒÂ­vel instalar o template');
    } finally {
      setInstalando(null);
    }
  };

  if (loading) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <LayoutTemplate size={48} className="mx-auto mb-4 animate-pulse opacity-30" />
        <p>Carregando templates...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-title-sm font-semibold">Templates de AutomaÃƒÂ§ÃƒÂ£o Ã¢â‚¬â€ Promo Brindes</h3>
        <Badge variant="outline" className="border-border">
          {templates.length} disponÃƒÂ­veis
        </Badge>
      </div>

      {erroCatalogo && (
        <div className="flex items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2">
          <p className="text-meta text-destructive">
            NÃƒÂ£o foi possÃƒÂ­vel ler os templates salvos ({erroCatalogo}). Mostrando o catÃƒÂ¡logo embutido; o que vocÃƒÂª instalar aqui ÃƒÂ© gravado no banco.
          </p>
          <Button variant="outline" size="sm" onClick={() => void carregar()}>
            <RefreshCw size={12} className="mr-1" />
            Tentar de novo
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {templates.map((tpl) => {
          // Templates de catalogo citam tabelas do ERP; so o que existe aqui pode rodar.
          const externos = tpl.steps
            .map((step) => step.config?.table)
            .filter((d): d is string => typeof d === 'string')
            .filter((tabela) => !TABELAS_DO_BANCO.has(tabela));
          return (
          <Card key={tpl.slug} className="bg-card border-border hover:border-primary/50 transition-colors">
            <CardContent className="p-5">
              <div className="flex items-center gap-3 mb-3">
                <span className="text-2xl">{tpl.icon}</span>
                <div>
                  <p className="font-semibold text-body-sm">{tpl.name}</p>
                  <Badge className={DIFFICULTY_COLORS[tpl.difficulty] ?? ''}>{tpl.difficulty}</Badge>
                </div>
              </div>
              <p className="text-meta text-muted-foreground mb-3 line-clamp-2">{tpl.description}</p>
              <div className="flex flex-wrap gap-1 mb-3">
                {tpl.required_integrations.map((i) => (
                  <Badge key={i} variant="outline" className="text-meta border-border">
                    {i}
                  </Badge>
                ))}
              </div>
              <div className="flex items-center justify-between text-meta text-muted-foreground">
                <span>{tpl.steps.length} etapas</span>
                <span>~{tpl.estimated_setup_minutes}min setup</span>
              </div>
              <div className="mt-3 text-meta text-muted-foreground border-t border-border pt-3">
                <p className="font-medium text-muted-foreground mb-1">Fluxo:</p>
                {tpl.steps.map((step, i) => (
                  <span key={i} className="inline-flex items-center">
                    {i > 0 && <ArrowRight size={10} className="mx-1 text-muted-foreground/50" />}
                    <span
                      className={
                        step.type === 'trigger'
                          ? 'text-primary'
                          : step.type === 'notification'
                            ? 'text-nexus-emerald'
                            : 'text-muted-foreground'
                      }
                    >
                      {step.name}
                    </span>
                  </span>
                ))}
              </div>
              <Button
                className="w-full mt-4"
                size="sm"
                // Etapa que consulta tabela fora deste banco nao pode ser instalada como se funcionasse.
                disabled={instalando === tpl.slug || externos.length > 0}
                onClick={() => void usar(tpl)}
              >
                {instalando === tpl.slug ? (
                  <Loader2 size={14} className="mr-1 animate-spin" />
                ) : (
                  <Download size={14} className="mr-1" />
                )}
                {instalados.has(tpl.slug) ? 'Usar de novo' : 'Usar este template'}
              </Button>
              {instalados.has(tpl.slug) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full mt-1 text-meta"
                  onClick={() => navigate('/workflows')}
                >
                  <ExternalLink size={12} className="mr-1" />
                  Ver no editor de automaÃƒÂ§ÃƒÂµes
                </Button>
              )}
              {externos.length > 0 && (
                <p className="mt-3 text-meta text-nexus-amber">
                  Depende de dados que ainda nao chegam a este sistema: {externos.join(', ')}.
                </p>
              )}
            </CardContent>
          </Card>
          );
        })}
      </div>
    </div>
  );
}
