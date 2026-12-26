/**
 * MiddlewarePipelinePanel — Catálogo de middlewares com interruptores locais.
 *
 * Etapa 188: o cabeçalho dizia que o painel ligava o
 * middlewarePipelineService à MonitoringPage, e o arquivo não importava o service — nada era persistido nem
 * aplicado. Corrigido o texto, não a ligação: decidir o destino do pipeline é a
 * etapa 189. Enquanto isso a UI marca o painel como simulado, na mesma forma de
 * AlertRuleEditor.tsx:38-41.
 */
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Layers, Shield, DollarSign, Eye, RefreshCcw, Zap } from 'lucide-react';

const AVAILABLE_MIDDLEWARES = [
  {
    id: 'logging',
    name: 'Logging & Tracing',
    icon: Eye,
    description: 'Registra todas as requisições e respostas',
    priority: 1,
  },
  {
    id: 'token_counter',
    name: 'Token Counter',
    icon: Zap,
    description: 'Contabiliza tokens de entrada e saída',
    priority: 10,
  },
  {
    id: 'caching',
    name: 'Smart Cache',
    icon: DollarSign,
    description: 'Cache inteligente para evitar chamadas duplicadas',
    priority: 20,
  },
  {
    id: 'pii_redaction',
    name: 'PII Redaction',
    icon: Shield,
    description: 'Remove dados pessoais antes de enviar ao LLM',
    priority: 30,
  },
  {
    id: 'retry',
    name: 'Auto Retry',
    icon: RefreshCcw,
    description: 'Retenta em caso de falha',
    priority: 50,
  },
];

export function MiddlewarePipelinePanel() {
  // `cost_tracker` não existe em AVAILABLE_MIDDLEWARES: ficava no estado e inflava o badge.
  const [enabledIds, setEnabledIds] = useState<Set<string>>(new Set(['logging', 'token_counter']));

  const toggleMiddleware = (id: string) => {
    setEnabledIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const pipelineSize = enabledIds.size;

  return (
    <div className="space-y-4 p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-primary" />
          <h3 className="text-body-sm font-heading font-semibold text-foreground">
            Middleware Pipeline
          </h3>
          <Badge variant="secondary" className="text-meta">
            {pipelineSize} ativo(s)
          </Badge>
          <Badge variant="outline" className="text-meta border-nexus-amber/40 text-nexus-amber">
            simulado
          </Badge>
        </div>
      </div>

      <p className="text-meta text-muted-foreground">
        Configuração proposta do pipeline de interceptors — não aplicada ao tráfego. As requisições
        LLM não passam por este painel.
      </p>

      <div className="space-y-2">
        {AVAILABLE_MIDDLEWARES.map((mw) => {
          const Icon = mw.icon;
          const enabled = enabledIds.has(mw.id);
          return (
            <div
              key={mw.id}
              className={`flex items-center gap-3 rounded-lg border p-3 transition-all ${enabled ? 'border-primary/30 bg-primary/5' : 'border-border/50 bg-secondary/20 opacity-60'}`}
            >
              <div
                className={`h-8 w-8 rounded-lg flex items-center justify-center ${enabled ? 'bg-primary/15' : 'bg-muted/30'}`}
              >
                <Icon className={`h-4 w-4 ${enabled ? 'text-primary' : 'text-muted-foreground'}`} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-meta font-semibold text-foreground">{mw.name}</p>
                  <Badge variant="outline" className="text-meta font-mono">
                    P{mw.priority}
                  </Badge>
                </div>
                <p className="text-meta text-muted-foreground">{mw.description}</p>
              </div>
              <Switch checked={enabled} onCheckedChange={() => toggleMiddleware(mw.id)} />
            </div>
          );
        })}
      </div>

      <div className="rounded-lg bg-secondary/20 border border-border/30 p-3">
        <p className="text-meta text-muted-foreground">
          <strong>Ordem de execução:</strong>{' '}
          {AVAILABLE_MIDDLEWARES.filter((m) => enabledIds.has(m.id))
            .sort((a, b) => a.priority - b.priority)
            .map((m) => m.name)
            .join(' → ') || 'Nenhum middleware ativo'}
        </p>
      </div>
    </div>
  );
}
