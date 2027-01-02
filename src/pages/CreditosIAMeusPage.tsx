/**
 * CreditosIAMeusPage — saldo, gasto do mes e extrato de IA do colaborador logado.
 *
 * Le apenas a propria carteira (`ia_creditos_meus`). Quando ainda nao ha vinculo
 * com o Departamento Pessoal, a tela explica o porque em vez de mostrar zeros
 * enganosos — sem vinculo nao existe cota a aplicar e a IA segue liberada.
 */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Coins, Info, Loader2, Plus, RefreshCw, Sparkles, TriangleAlert } from 'lucide-react';
import { Card, CardHeader, CardContent, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import {
  creditosIAService,
  CARTEIRA_AUSENTE,
  regrasDaCarteira,
  type LancamentoTipo,
} from '@/services/creditosIAService';

/** Chaves = tipos gravados em `ia_credito_lancamento.tipo` (CHECK da migration 20261229100000). */
const TIPO_LABEL: Record<
  LancamentoTipo,
  { text: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }
> = {
  renovacao_mensal: { text: 'Renovação mensal', variant: 'secondary' },
  venda: { text: 'Crédito de venda', variant: 'secondary' },
  estorno_venda: { text: 'Estorno', variant: 'destructive' },
  consumo: { text: 'Consumo', variant: 'outline' },
  credito_extra: { text: 'Pedido extra', variant: 'secondary' },
  ajuste: { text: 'Ajuste manual', variant: 'secondary' },
  medicao: { text: 'Medição', variant: 'outline' },
};

function fmt(n: number | null | undefined): string {
  return Number(n ?? 0).toLocaleString('pt-BR');
}

function fmtData(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('pt-BR');
}

export default function CreditosIAMeusPage() {
  const qc = useQueryClient();
  const [pedidoTokens, setPedidoTokens] = useState('');
  const [pedidoMotivo, setPedidoMotivo] = useState('');

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['creditos-ia-meus'],
    queryFn: () => creditosIAService.meuPainel(),
    refetchInterval: 60_000,
    retry: false,
  });

  const pedidoMutation = useMutation({
    mutationFn: () => creditosIAService.pedirExtra(Number(pedidoTokens), pedidoMotivo.trim()),
    onSuccess: () => {
      toast.success('Pedido enviado ao Coordenador de TI');
      setPedidoTokens('');
      setPedidoMotivo('');
      qc.invalidateQueries({ queryKey: ['creditos-ia-meus'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const indisponivel = error instanceof Error && error.message === CARTEIRA_AUSENTE;

  const cota = Number(data?.cota_mensal ?? 0);
  const gasto = Number(data?.gasto_mes ?? 0);
  const usoPct = cota > 0 ? Math.min((gasto / cota) * 100, 100) : 0;
  const porSistema = Object.entries(data?.por_sistema ?? {}).sort((a, b) => Number(b[1]) - Number(a[1]));
  const extrato = data?.extrato ?? [];
  const regraVigente = data?.regra ?? null;
  const regraParaTela = regraVigente ?? {
    carteira_ativa: data?.carteira_ativa === true,
    bloqueia: data?.bloqueia === true,
    cota_mensal_padrao_tokens: cota,
    teto_acumulo_tokens: data?.teto_acumulo_tokens ?? null,
    venda_x_reais: data?.venda_x_reais ?? 0,
    venda_closer_tokens: data?.venda_closer_tokens ?? 0,
    venda_sdr_tokens: data?.venda_sdr_tokens ?? 0,
  };
  const regras = regrasDaCarteira(regraParaTela);
  const regraDesde = regraVigente?.criado_em ?? data?.regra_criado_em ?? null;
  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-8 max-w-[1440px] mx-auto animate-page-enter">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center border border-primary/20">
            <Coins className="h-7 w-7 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-heading font-bold text-foreground">Meus créditos de IA</h1>
            <p className="text-body-sm text-muted-foreground">
              Saldo pessoal em tokens, consumo do mês e histórico. Renovação automática no primeiro
              dia do mês.
            </p>
          </div>
        </div>
        <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
          Atualizar
        </Button>
      </div>

      {isLoading && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      )}

      {indisponivel && (
        <Card>
          <CardContent className="flex items-center gap-3 py-8 text-body-sm text-muted-foreground">
            <Info className="h-5 w-5" />A carteira de créditos ainda não foi instalada neste
            ambiente. Enquanto isso, o uso de IA segue liberado.
          </CardContent>
        </Card>
      )}

      {error && !indisponivel && (
        <Card className="border-destructive/40">
          <CardContent className="flex items-center gap-3 py-8 text-body-sm text-destructive">
            <TriangleAlert className="h-5 w-5" />
            {error instanceof Error ? error.message : 'Falha ao carregar a carteira.'}
          </CardContent>
        </Card>
      )}

      {data && !data.vinculado && (
        <Card>
          <CardHeader>
            <CardTitle className="text-title-sm">Sem vínculo com o Departamento Pessoal</CardTitle>
            <CardDescription>
              A carteira é pessoal e por cargo, então precisa do seu cadastro no DP para calcular a
              cota. Sem vínculo não há limite a aplicar — o uso de IA continua liberado. Se você é
              colaborador da Promo Brindes, peça ao Coordenador de TI para vincular o seu e-mail
              corporativo.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {data?.vinculado && (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-body-sm font-medium">Saldo disponível</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold text-success">{fmt(data.saldo_tokens)}</span>
                  <span className="text-body-sm text-muted-foreground">tokens</span>
                </div>
                <p className="text-meta text-muted-foreground mt-1">
                  Acumula entre meses até o teto da regra.
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-body-sm font-medium">Consumo do mês</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-bold">{fmt(gasto)}</span>
                  <span className="text-body-sm text-muted-foreground">/ {fmt(cota)}</span>
                </div>
                <Progress value={usoPct} className="h-2" />
                <p className="text-meta text-muted-foreground">
                  {usoPct.toFixed(1)}% da cota mensal
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-body-sm font-medium">Renovação</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1">
                <span className="text-2xl font-bold">{data.renovacao_em ?? '—'}</span>
                <p className="text-meta text-muted-foreground">
                  Cargo: {data.cargo ?? 'não informado'} · {data.email_corporativo ?? 'sem e-mail'}
                </p>
                <p className="text-meta text-muted-foreground">
                  Modelo: {data.modelo ?? 'padrão'} {data.provedor ? `(${data.provedor})` : ''}
                </p>
              </CardContent>
            </Card>
          </div>

          {!data.carteira_ativa && (
            <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 p-3 text-body-sm text-warning">
              <Info className="h-4 w-4 mt-0.5" />A carteira está desligada pelo Coordenador de TI: o
              saldo é registrado, mas não bloqueia o uso de IA.
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-title-sm">Consumo por sistema</CardTitle>
                <CardDescription>
                  Tokens gastos neste mês, por sistema que chamou a IA.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {porSistema.length === 0 ? (
                  <p className="py-6 text-center text-body-sm text-muted-foreground">
                    Nenhum consumo neste mês.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {porSistema.map(([sistema, total]) => (
                      <div
                        key={sistema}
                        className="flex items-center justify-between border-b last:border-b-0 py-2"
                      >
                        <span className="text-body-sm">{sistema}</span>
                        <span className="text-body-sm font-medium">{fmt(total)} tokens</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-title-sm">
                  <Sparkles className="h-4 w-4" />
                  Pedir mais crédito
                </CardTitle>
                <CardDescription>
                  O pedido vai para o Coordenador de TI. A aprovação soma tokens ao seu saldo.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="credito-tokens">Tokens adicionais</Label>
                  <Input
                    id="credito-tokens"
                    type="number"
                    min={1}
                    step={1}
                    value={pedidoTokens}
                    onChange={(e) => setPedidoTokens(e.target.value)}
                    placeholder="ex: 50000"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="credito-motivo">Motivo</Label>
                  <Textarea
                    id="credito-motivo"
                    value={pedidoMotivo}
                    onChange={(e) => setPedidoMotivo(e.target.value)}
                    placeholder="ex: campanha de fim de ano com 3 agentes novos"
                    rows={3}
                  />
                </div>
                <Button
                  onClick={() => pedidoMutation.mutate()}
                  disabled={
                    pedidoMutation.isPending ||
                    !(Number(pedidoTokens) > 0) ||
                    pedidoMotivo.trim().length < 3
                  }
                >
                  {pedidoMutation.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="mr-2 h-4 w-4" />
                  )}
                  Enviar pedido
                </Button>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-title-sm">Como funcionam os créditos</CardTitle>
              <CardDescription>
                Regras da carteira pedidas pelo dono em 14 e 15/12: o saldo acumula, o estorno
                perdoa, e toda alteração fica registrada com quem, quando e o valor antes e depois.
                {regraDesde ? ` Regra vigente desde ${fmtData(regraDesde)}.` : ''}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {regras.map((r) => (
                  <li key={r.chave} className="rounded-lg border p-3">
                    <Badge variant="outline">{r.rotulo}</Badge>
                    <p className="mt-2 text-body-sm text-foreground">{r.texto}</p>
                    <p className="mt-1 text-caption text-muted-foreground">{r.quando}</p>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-title-sm">Extrato</CardTitle>
              <CardDescription>
                Últimos 50 lançamentos. O razão é append-only: nada é editado nem apagado.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {extrato.length === 0 ? (
                <p className="py-6 text-center text-body-sm text-muted-foreground">
                  Sem lançamentos ainda.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Quando</TableHead>
                        <TableHead>Tipo</TableHead>
                        <TableHead className="text-right">Tokens</TableHead>
                        <TableHead>Sistema</TableHead>
                        <TableHead>Função</TableHead>
                        <TableHead>Modelo</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {extrato.map((lanc, i) => {
                        const meta = TIPO_LABEL[lanc.tipo] ?? {
                          text: lanc.tipo,
                          variant: 'outline' as const,
                        };
                        return (
                          <TableRow key={`${lanc.quando}-${i}`}>
                            <TableCell className="text-body-sm">{fmtData(lanc.quando)}</TableCell>
                            <TableCell>
                              <Badge variant={meta.variant}>{meta.text}</Badge>
                            </TableCell>
                            <TableCell
                              className={`text-right font-medium ${lanc.tokens < 0 ? 'text-destructive' : 'text-success'}`}
                            >
                              {lanc.tokens > 0 ? '+' : ''}
                              {fmt(lanc.tokens)}
                            </TableCell>
                            <TableCell className="text-body-sm">{lanc.sistema ?? '—'}</TableCell>
                            <TableCell className="text-body-sm">{lanc.funcao ?? '—'}</TableCell>
                            <TableCell className="text-body-sm">{lanc.modelo ?? '—'}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
