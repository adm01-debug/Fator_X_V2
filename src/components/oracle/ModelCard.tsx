import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { ModelResponse } from '@/stores/oracleStore';
import { emReais } from '@/lib/llmPricing';
import { ChevronDown, ChevronRight } from 'lucide-react';

interface ModelCardProps {
  response: ModelResponse;
  rank?: number;
  showThinking: boolean;
}

export function ModelCard({ response, rank, showThinking }: ModelCardProps) {
  const [expanded, setExpanded] = useState(false);
  const shortName = response.model.split('/').pop() || response.model;

  // Extract thinking from content if present
  let thinking = response.thinking || '';
  let mainContent = response.content;

  if (!thinking && mainContent.includes('💭')) {
    const parts = mainContent.split(/(?=Resposta:|## Resposta)/);
    if (parts.length > 1) {
      thinking = parts[0];
      mainContent = parts.slice(1).join('');
    }
  }

  return (
    <div className="nexus-card">
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-meta font-mono">
            {shortName}
          </Badge>
          {rank && (
            <Badge
              variant="default"
              className="text-meta bg-primary/20 text-primary border-primary/30"
            >
              #{rank}
            </Badge>
          )}
          {response.model_replaced && response.original_model && (
            <span className="text-meta text-muted-foreground">
              no lugar de {response.original_model.split('/').pop()}
            </span>
          )}
          {(response as { failover?: boolean }).failover && (
            <Badge
              variant="outline"
              className="text-meta bg-nexus-amber/10 text-nexus-amber border-nexus-amber/30 animate-pulse"
            >
              FAILOVER
            </Badge>
          )}
        </div>
        <Badge variant={response.success ? 'default' : 'destructive'} className="text-meta">
          {response.success ? '✓' : '✗'}
        </Badge>
      </div>

      <p className="text-meta text-muted-foreground mb-2 font-medium">{response.persona}</p>

      {/* Thinking toggle */}
      {showThinking && thinking && (
        <div className="mb-2">
          <button
            onClick={() => setExpanded(!expanded)}
            className="flex items-center gap-1 text-meta text-muted-foreground hover:text-foreground transition-colors"
          >
            {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            💭 {expanded ? 'Ocultar raciocínio' : 'Ver raciocínio'}
          </button>
          {expanded && (
            <div className="overflow-hidden">
              <div className="mt-2 p-2.5 rounded-md bg-secondary/40 border border-border/30 text-meta text-muted-foreground whitespace-pre-wrap max-h-[200px] overflow-y-auto">
                {thinking}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main content */}
      <div className="text-meta text-foreground whitespace-pre-wrap max-h-[300px] overflow-y-auto">
        {mainContent}
      </div>

      {/* Footer metrics */}
      <div className="flex gap-3 mt-3 pt-2 border-t border-border/30 text-meta text-muted-foreground">
        <span>{response.tokens?.total || 0} tok</span>
        <span>⏱️ {(response.latency_ms / 1000).toFixed(1)}s</span>
        <span title={`US$ ${(response.cost_usd || 0).toFixed(4)}`}>💰 {emReais(response.cost_usd || 0)}</span>
      </div>
    </div>
  );
}
