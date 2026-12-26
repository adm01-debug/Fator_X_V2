/**
 * SloEdgeFunctionsPanel — SLO por edge function.
 *
 * A view `edge_function_slo` e a RPC `get_edge_slo_summary` existiam desde a
 * migration `20261213120000_telemetria_ferramentas_e_edges.sql`, mas nenhuma
 * tela as lia: a taxa de erro de cada edge ficava só no banco. Aqui aparece
 * qual função falha, com que latência e desde quando ninguém a chamou.
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Loader2, RefreshCw, ServerCrash } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { fetchEdgeSloSummary } from '@/lib/slo/sloService';

const JANELAS = [
  { valor: '6', rotulo: 'últimas 6 h' },
  { valor: '24', rotulo: 'últimas 24 h' },
  { valor: '168', rotulo: 'últimos 7 dias' },
] as const;

function quando(iso: string | null): string {
  if (!iso) return 'nunca';
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SloEdgeFunctionsPanel() {
  const [janela, setJanela] = useState<string>('24');

  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ['slo-edge', janela],
    queryFn: () => fetchEdgeSloSummary(Number(janela)),
    retry: false,
  });

  const funcoes = data?.por_funcao ?? [];
  const temDado = funcoes.length > 0;

  return (
    <div className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
          <ServerCrash className="h-4 w-4 text-nexus-blue" /> SLO por edge function
          {temDado && (
            <Badge variant="outline" className="text-meta">
              {funcoes.length} função{funcoes.length === 1 ? '' : 'ões'}
            </Badge>
          )}
        </h3>
        <div className="flex items-center gap-3">
          <Select value={janela} onValueChange={setJanela}>
            <SelectTrigger className="h-8 w-[160px] text-meta" aria-label="Janela do SLO por edge">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {JANELAS.map((j) => (
                <SelectItem key={j.valor} value={j.valor}>
                  {j.rotulo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            aria-label="Recarregar SLO por edge function"
          >
            {isFetching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : error ? (
        <p className="py-6 text-center text-meta text-muted-foreground">
          Não foi possível ler o SLO por edge: {error.message}
        </p>
      ) : !temDado ? (
        <p className="py-6 text-center text-meta text-muted-foreground">
          Nenhuma edge function instrumentada na janela escolhida.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-4 mb-3 text-meta text-muted-foreground">
            <span>{data?.invocacoes ?? 0} invocações</span>
            <span>{data?.falhas ?? 0} falha(s)</span>
            <span>taxa de erro {data?.taxa_erro_pct ?? 0}%</span>
            {data?.disponivel === false && (
              <span className="text-foreground">telemetria ausente na janela</span>
            )}
          </div>

          <div className="overflow-x-auto">
            <Table className="w-full text-meta">
              <TableHeader>
                <TableRow className="text-left text-muted-foreground border-b border-border/40">
                  <TableHead className="py-2 pr-3 font-medium">Função</TableHead>
                  <TableHead className="py-2 pr-3 font-medium text-right">Invoc.</TableHead>
                  <TableHead className="py-2 pr-3 font-medium text-right">Falhas</TableHead>
                  <TableHead className="py-2 pr-3 font-medium text-right">Erro</TableHead>
                  <TableHead className="py-2 pr-3 font-medium text-right">p50</TableHead>
                  <TableHead className="py-2 pr-3 font-medium text-right">p95</TableHead>
                  <TableHead className="py-2 pr-3 font-medium text-right">p99</TableHead>
                  <TableHead className="py-2 font-medium">Última</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-border/40">
                {funcoes.map((f) => (
                  <TableRow key={f.function_name} className="hover:bg-secondary/30">
                    <TableCell
                      className="py-2 pr-3 font-mono text-foreground truncate max-w-[220px]"
                      title={f.function_name}
                    >
                      {f.function_name}
                    </TableCell>
                    <TableCell className="py-2 pr-3 text-right">{f.invocacoes}</TableCell>
                    <TableCell className="py-2 pr-3 text-right">{f.falhas}</TableCell>
                    <TableCell
                      className={`py-2 pr-3 text-right ${
                        f.taxa_erro_pct > 5 ? 'text-destructive font-medium' : ''
                      }`}
                    >
                      {f.taxa_erro_pct}%
                    </TableCell>
                    <TableCell className="py-2 pr-3 text-right">{f.p50_ms} ms</TableCell>
                    <TableCell className="py-2 pr-3 text-right">{f.p95_ms} ms</TableCell>
                    <TableCell className="py-2 pr-3 text-right">{f.p99_ms} ms</TableCell>
                    <TableCell className="py-2 text-muted-foreground whitespace-nowrap">
                      {quando(f.ultima_invocacao)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
