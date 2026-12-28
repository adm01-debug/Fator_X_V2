/** Falhas por ferramenta dos agentes. O resumo existia no banco e no serviço, sem tela. */
import { useQuery } from '@tanstack/react-query';
import { Wrench } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { fetchToolFailureSummary } from '@/lib/slo/sloService';

export default function SloToolFailuresPanel({ windowHours }: { windowHours: number }) {
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['slo-ferramentas', windowHours],
    queryFn: () => fetchToolFailureSummary(windowHours),
    retry: false,
  });
  const comFalha = (data?.por_ferramenta ?? []).filter((f) => f.falhas > 0);

  return (
    <div className="nexus-card">
      <h3 className="mb-3 flex items-center gap-2 text-body-sm font-heading font-semibold text-foreground">
        <Wrench className="h-4 w-4 text-nexus-blue" /> Falhas por ferramenta
        {data?.disponivel && (
          <Badge variant={data.falhas > 0 ? 'destructive' : 'outline'} className="text-meta">
            {data.falhas}/{data.chamadas} ({data.taxa_erro_pct}%)
          </Badge>
        )}
      </h3>
      {error ? (
        <QueryErrorState
          error={error}
          onRetry={() => void refetch()}
          title="Não foi possível ler as falhas por ferramenta"
        />
      ) : isLoading ? (
        <p className="text-meta text-muted-foreground">Carregando…</p>
      ) : !data?.disponivel ? (
        <p className="text-meta text-muted-foreground">
          Nenhuma ferramenta foi chamada por agente nas últimas {windowHours} h.
        </p>
      ) : comFalha.length === 0 ? (
        <p className="text-meta text-muted-foreground">Nenhuma falha no período.</p>
      ) : (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-meta text-muted-foreground">
          {comFalha.map((f) => (
            <li key={f.tool_name}>
              <span className="font-mono text-foreground">{f.tool_name}</span> {f.falhas}/
              {f.chamadas}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
