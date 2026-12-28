/**
 * Cost Anomaly Widget — Dashboard summary card
 */
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, ArrowRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { QueryErrorState } from "@/components/shared/QueryErrorState";
import { countActiveAlerts } from "@/services/costAnomalyService";

export function CostAnomalyWidget() {
  const { data: count, error, isError, refetch } = useQuery({
    queryKey: ["cost-alerts-count"],
    queryFn: countActiveAlerts,
    refetchInterval: 60_000,
  });

  // Sem leitura não há como afirmar "Sem anomalias".
  if (isError) {
    return (
      <QueryErrorState
        variant="inline"
        title="Não foi possível ler as anomalias de custo"
        error={error}
        onRetry={() => void refetch()}
      />
    );
  }

  const temAlerta = (count ?? 0) > 0;

  return (
    <Link to="/observability/cost-anomalies" className="block">
      <Card className="hover:border-primary/50 transition-colors">
        <CardContent className="p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {temAlerta ? (
              <AlertTriangle className="h-5 w-5 text-warning" />
            ) : (
              <CheckCircle2
                className={`h-5 w-5 ${count === undefined ? "text-muted-foreground" : "text-success"}`}
              />
            )}
            <div>
              <p className="text-body-sm font-medium">Anomalias de custo (não reconhecidas)</p>
              <p className="text-meta text-muted-foreground">
                {count === undefined
                  ? "Verificando…"
                  : temAlerta
                    ? `${count} alerta(s) ativo(s)`
                    : "Sem anomalias"}
              </p>

            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-muted-foreground" />
        </CardContent>
      </Card>
    </Link>
  );
}
