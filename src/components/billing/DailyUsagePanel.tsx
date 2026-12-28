/**
 * DailyUsagePanel — uso diário agregado via `get_workspace_daily_usage_v2`,
 * RPC declarada no schema e que nenhuma tela chamava (medido em 17/12/2026).
 *
 * A aba "Registros de uso" lista lançamento a lançamento; isto mostra a
 * tendência por dia sem varrer `usage_records` no cliente — a agregação é do
 * banco.
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { CalendarRange, Loader2, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { EstadoObjetoBanco } from '@/components/shared/EstadoObjetoBanco';
import { useWorkspaceId } from '@/hooks/use-data';
import { getUsoDiario, projetarFimDoMes } from '@/services/billingService';

const JANELAS = [
  { valor: '7', rotulo: 'últimos 7 dias' },
  { valor: '30', rotulo: 'últimos 30 dias' },
  { valor: '90', rotulo: 'últimos 90 dias' },
] as const;

/**
 * `usage_date` e DATE do Postgres (sem hora). Passar por `new Date()` interpreta
 * como meia-noite UTC e, em America/Sao_Paulo, cai no dia anterior. Formata os
 * componentes da propria string, sem conversao de fuso.
 */
function dia(iso: string): string {
  const [ano, mes, diaMes] = iso.slice(0, 10).split('-');
  return `${diaMes}/${mes}/${ano}`;
}

export function DailyUsagePanel() {
  const { data: workspaceId } = useWorkspaceId();
  const [janela, setJanela] = useState<string>('30');

  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ['uso-diario', workspaceId, janela],
    queryFn: () => getUsoDiario(workspaceId as string, Number(janela)),
    enabled: Boolean(workspaceId),
    retry: false,
  });

  // 31 dias cobrem o mês corrente inteiro, seja qual for a janela escolhida acima.
  const mesAtual = useQuery({
    queryKey: ['uso-diario', workspaceId, '31'],
    queryFn: () => getUsoDiario(workspaceId as string, 31),
    enabled: Boolean(workspaceId),
    retry: false,
  });
  const projecao =
    mesAtual.data?.disponibilidade === 'ok' ? projetarFimDoMes(mesAtual.data.linhas) : null;

  const linhas = data?.linhas ?? [];
  const temDado = data?.disponibilidade === 'ok' && linhas.length > 0;
  // Soma em centavos: float acumula 0.1+1.4 = 1.4000000000000001 e o painel
  // exibiria US$ 1.4000 para um total de 1.5000.
  const custo = linhas.reduce((s, l) => s + Math.round((l.total_cost_usd ?? 0) * 100), 0) / 100;
  const tokens = linhas.reduce((s, l) => s + (l.total_tokens ?? 0), 0);
  const pico = temDado
    ? linhas.reduce((a, b) => (b.total_cost_usd > a.total_cost_usd ? b : a))
    : null;

  return (
    <div className="nexus-card">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
          <CalendarRange className="h-4 w-4 text-nexus-cyan" /> Uso diário
          {temDado && (
            <Badge variant="outline" className="text-meta">
              {linhas.length} dia{linhas.length === 1 ? '' : 's'}
            </Badge>
          )}
        </h3>
        <div className="flex items-center gap-3">
          <Select value={janela} onValueChange={setJanela}>
            <SelectTrigger className="h-8 w-[160px] text-meta" aria-label="Janela do uso diário">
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
            aria-label="Recarregar uso diário"
          >
            {isFetching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>

      {mesAtual.isError && (
        <p role="alert" className="mb-3 text-meta text-destructive">
          Não foi possível calcular a projeção do mês.
        </p>
      )}
      {projecao && projecao.gasto > 0 && (
        <p className="mb-3 text-meta text-muted-foreground">
          <span className="font-semibold text-foreground">
            Projeção para o fim do mês: US$ {projecao.projetado.toFixed(4)}
          </span>{' '}
          · US$ {projecao.gasto.toFixed(4)} gastos em {projecao.diasCorridos} de{' '}
          {projecao.diasDoMes} dias
        </p>
      )}

      <EstadoObjetoBanco
        objeto={data?.objeto ?? 'get_workspace_daily_usage_v2'}
        carregando={!workspaceId || isLoading}
        erro={error}
        disponibilidade={data?.disponibilidade}
        vazio={data?.disponibilidade === 'ok' && linhas.length === 0}
        acao="ler o uso diário"
        textoVazio="Nenhum consumo registrado na janela escolhida."
      />

      {temDado && (
        <>
          <div className="flex flex-wrap gap-4 mb-3 text-meta text-muted-foreground">
            <span>US$ {custo.toFixed(4)} no período</span>
            <span>{tokens} tokens</span>
            {pico && (
              <span className="text-foreground">
                pico: {dia(pico.usage_date)} · US$ {pico.total_cost_usd.toFixed(4)}
              </span>
            )}
          </div>

          <ul className="divide-y divide-border">
            {linhas.map((l) => (
              <li
                key={l.usage_date}
                className="flex flex-wrap items-center justify-between gap-3 py-2"
              >
                <span className="text-body-sm font-medium text-foreground">
                  {dia(l.usage_date)}
                </span>
                <span className="text-meta text-muted-foreground">
                  {l.total_tokens} tokens · US$ {l.total_cost_usd.toFixed(4)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
