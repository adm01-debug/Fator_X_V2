/**
 * KnowledgeGraphHealthCard — saúde do grafo de conhecimento
 * (`knowledge_graph_health_v`), view declarada no schema e que nenhuma página
 * lia (medido em 17/12/2026).
 *
 * Fecha o fio com `refresh_knowledge_graph_health`, exposta na aba Rotinas de
 * `/system-jobs` nesta mesma sessão: sem esta leitura, o recálculo atualizaria
 * um número invisível.
 */
import { useQuery } from '@tanstack/react-query';
import { Activity, Loader2, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { EstadoObjetoBanco } from '@/components/shared/EstadoObjetoBanco';
import { useWorkspaceId } from '@/hooks/use-data';
import {
  DIMENSOES_SAUDE,
  faixaSaude,
  lerSaudeGrafo,
  type FaixaSaude,
} from '@/services/knowledgeGraphHealthService';

const VARIANTE: Record<FaixaSaude, 'outline' | 'secondary' | 'destructive'> = {
  boa: 'outline',
  atencao: 'secondary',
  ruim: 'destructive',
  sem_dado: 'secondary',
};

const ROTULO_FAIXA: Record<FaixaSaude, string> = {
  boa: 'boa',
  atencao: 'atenção',
  ruim: 'ruim',
  sem_dado: 'sem dado',
};

export function KnowledgeGraphHealthCard() {
  const { data: workspaceId } = useWorkspaceId();

  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ['knowledge-graph-health', workspaceId],
    queryFn: () => lerSaudeGrafo(workspaceId as string),
    enabled: Boolean(workspaceId),
    retry: false,
  });

  const saude = data?.saude ?? null;
  const temDado = data?.disponibilidade === 'ok' && saude !== null;
  const faixaTotal = faixaSaude(saude?.total_score);

  return (
    <div className="nexus-card">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
          <Activity className="h-4 w-4 text-nexus-green" /> Saúde do grafo
          {temDado && (
            <Badge variant={VARIANTE[faixaTotal]} className="text-meta">
              {saude?.total_score ?? '—'} · {ROTULO_FAIXA[faixaTotal]}
            </Badge>
          )}
        </h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
          aria-label="Recarregar saúde do grafo"
        >
          {isFetching ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
        </Button>
      </div>

      <EstadoObjetoBanco
        objeto={data?.objeto ?? 'knowledge_graph_health_v'}
        carregando={!workspaceId || isLoading}
        erro={error}
        disponibilidade={data?.disponibilidade}
        vazio={data?.disponibilidade === 'ok' && saude === null}
        acao="ler a saúde do grafo"
        textoVazio="Ainda não há cálculo de saúde para este workspace. Rode 'Recalcular saúde do grafo de conhecimento' na aba Rotinas de /system-jobs."
      />

      {temDado && saude && (
        <>
          <ul className="space-y-2">
            {DIMENSOES_SAUDE.map((d) => {
              const valor = saude[d.chave] as number | null;
              return (
                <li key={d.chave}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-body-sm text-foreground">{d.rotulo}</span>
                    <span className="text-meta text-muted-foreground">
                      {valor ?? '—'} · {d.explica}
                    </span>
                  </div>
                  <Progress value={valor ?? 0} className="h-1.5 mt-1" />
                </li>
              );
            })}
          </ul>
          <p className="text-meta text-muted-foreground mt-3">
            Calculado em{' '}
            {saude.computed_at ? new Date(saude.computed_at).toLocaleString('pt-BR') : '—'}
          </p>
        </>
      )}
    </div>
  );
}
