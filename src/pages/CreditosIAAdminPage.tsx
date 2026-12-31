/**
 * CreditosIAAdminPage — painel do Coordenador de TI (/settings/creditos-ia).
 *
 * Uma regra vale por workspace e e append-only: salvar cria uma linha nova com
 * motivo obrigatorio, e o historico fica visivel. A cota efetiva de cada pessoa
 * e excecao por pessoa > cota do cargo > cota padrao.
 */
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Coins, Info, Loader2, Save, TriangleAlert, X } from 'lucide-react';
import { Card, CardHeader, CardContent, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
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
  type CreditoRegra,
} from '@/services/creditosIAService';

type Par = { chave: string; valor: string };

function fmt(n: number | null | undefined): string {
  return Number(n ?? 0).toLocaleString('pt-BR');
}

function fmtData(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('pt-BR');
}

function pares(map: Record<string, number> | undefined): Par[] {
  const entradas = Object.entries(map ?? {}).map(([chave, valor]) => ({
    chave,
    valor: String(valor),
  }));
  return entradas.length > 0 ? entradas : [{ chave: '', valor: '' }];
}

function paraMapa(pares: Par[]): Record<string, number> {
  const mapa: Record<string, number> = {};
  for (const par of pares) {
    const chave = par.chave.trim();
    const valor = Number(par.valor);
    if (chave && Number.isFinite(valor) && valor > 0) mapa[chave] = Math.trunc(valor);
  }
  return mapa;
}

const CAMPOS_VAZIOS = {
  carteira_ativa: false,
  bloqueia: false,
  cota_mensal_padrao_tokens: '',
  venda_x_reais: '',
  venda_closer_tokens: '',
  venda_sdr_tokens: '',
  provedor: '',
  modelo: '',
  teto_acumulo_tokens: '',
};

export default function CreditosIAAdminPage() {
  const qc = useQueryClient();
  const [campos, setCampos] = useState(CAMPOS_VAZIOS);
  const [cotasCargo, setCotasCargo] = useState<Par[]>(pares({}));
  const [motivo, setMotivo] = useState('');
  const [excecaoAberta, setExcecaoAberta] = useState<string | null>(null);
  const [excecaoTokens, setExcecaoTokens] = useState('');
  const [decisaoMotivo, setDecisaoMotivo] = useState<Record<string, string>>({});

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['creditos-ia-painel'],
    queryFn: () => creditosIAService.painelAdmin(),
    retry: false,
  });

  const regra: CreditoRegra | undefined = data?.regra;

  useEffect(() => {
    if (!regra) return;
    setCampos({
      carteira_ativa: regra.carteira_ativa,
      bloqueia: regra.bloqueia ?? false,
      cota_mensal_padrao_tokens: String(regra.cota_mensal_padrao_tokens ?? 0),
      venda_x_reais: String(regra.venda_x_reais ?? 0),
      venda_closer_tokens: String(regra.venda_closer_tokens ?? 0),
      venda_sdr_tokens: String(regra.venda_sdr_tokens ?? 0),
      provedor: regra.provedor ?? '',
      modelo: regra.modelo ?? '',
      teto_acumulo_tokens:
        regra.teto_acumulo_tokens === null ? '' : String(regra.teto_acumulo_tokens),
    });
    setCotasCargo(pares(regra.cota_por_cargo));
  }, [regra]);

  const salvar = useMutation({
    mutationFn: (payload: Record<string, unknown>) => creditosIAService.salvarRegra(payload),
    onSuccess: (r) => {
      toast.success(
        r.sua_cota_mantida
          ? 'Regra salva. A sua cota não mudou: outra pessoa precisa defini-la.'
          : 'Regra salva',
      );
      setMotivo('');
      qc.invalidateQueries({ queryKey: ['creditos-ia-painel'] });
      qc.invalidateQueries({ queryKey: ['creditos-ia-meus'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const decidir = useMutation({
    mutationFn: (v: { id: string; aprovar: boolean }) =>
      creditosIAService.decidirPedido(v.id, v.aprovar, decisaoMotivo[v.id] ?? undefined),
    onSuccess: () => {
      toast.success('Pedido decidido');
      qc.invalidateQueries({ queryKey: ['creditos-ia-painel'] });
      qc.invalidateQueries({ queryKey: ['creditos-ia-meus'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const excecoes = useMemo(() => regra?.excecoes ?? {}, [regra]);
  const pedidosPendentes = (data?.pedidos ?? []).filter((p) => p.situacao === 'pendente');
  const pedidosDecididos = (data?.pedidos ?? []).filter(
    (p) => p.situacao === 'aprovado' || p.situacao === 'recusado',
  );
  const indisponivel = error instanceof Error && error.message === CARTEIRA_AUSENTE;

  function montarRegra(extra?: Record<string, unknown>): Record<string, unknown> | null {
    if (motivo.trim().length < 3) {
      toast.error('Descreva o motivo da mudança (vai para o histórico).');
      return null;
    }
    return {
      carteira_ativa: campos.carteira_ativa,
      bloqueia: campos.bloqueia,
      cota_mensal_padrao_tokens: Number(campos.cota_mensal_padrao_tokens || 0),
      cota_por_cargo: paraMapa(cotasCargo),
      excecoes,
      venda_x_reais: Number(campos.venda_x_reais || 0),
      venda_closer_tokens: Number(campos.venda_closer_tokens || 0),
      venda_sdr_tokens: Number(campos.venda_sdr_tokens || 0),
      provedor: campos.provedor || null,
      modelo: campos.modelo || null,
      teto_acumulo_tokens: campos.teto_acumulo_tokens || null,
      motivo: motivo.trim(),
      ...extra,
    };
  }

  function salvarExcecao(dpColaboradorId: string) {
    const tokens = Number(excecaoTokens);
    if (!(tokens > 0)) {
      toast.error('Informe uma cota em tokens maior que zero.');
      return;
    }
    const payload = montarRegra({
      excecoes: { ...excecoes, [dpColaboradorId]: Math.trunc(tokens) },
    });
    if (payload) {
      salvar.mutate(payload, {
        onSuccess: () => {
          setExcecaoAberta(null);
          setExcecaoTokens('');
        },
      });
    }
  }

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-8 max-w-[1440px] mx-auto animate-page-enter">
      <div className="flex items-center gap-4">
        <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center border border-primary/20">
          <Coins className="h-7 w-7 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-heading font-bold text-foreground">
            Créditos de IA por cargo
          </h1>
          <p className="text-body-sm text-muted-foreground">
            Cotas pessoais em tokens, validade, crédito por venda e pedidos extras. O colaborador e
            o cargo vêm do Departamento Pessoal.
          </p>
        </div>
      </div>

      {isLoading && <Skeleton className="h-40 w-full" />}

      {indisponivel && (
        <Card>
          <CardContent className="flex items-center gap-3 py-8 text-body-sm text-muted-foreground">
            <Info className="h-5 w-5" />A carteira de créditos ainda não foi instalada no banco.
            Aplique a migration
            <code className="mx-1 rounded bg-muted px-1">20261215234500_ia_creditos_carteira</code>
            para liberar esta tela.
          </CardContent>
        </Card>
      )}

      {error && !indisponivel && (
        <Card className="border-destructive/40">
          <CardContent className="flex items-center gap-3 py-8 text-body-sm text-destructive">
            <TriangleAlert className="h-5 w-5" />
            {error instanceof Error ? error.message : 'Falha ao carregar o painel.'}
          </CardContent>
        </Card>
      )}

      {data && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-title-sm">Regra vigente</CardTitle>
              <CardDescription>
                Vigente desde {fmtData(regra?.criado_em)}. Salvar cria uma nova versão — o histórico
                nunca é apagado.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex items-center justify-between rounded-lg border p-4">
                <div>
                  <Label className="text-title-sm">Carteira ativa</Label>
                  <p className="text-body-sm text-muted-foreground">
                    Desligada: o saldo continua sendo registrado, mas não bloqueia chamadas de IA.
                  </p>
                </div>
                <Switch
                  checked={campos.carteira_ativa}
                  onCheckedChange={(v) => setCampos({ ...campos, carteira_ativa: v })}
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border p-4">
                <div>
                  <Label className="text-title-sm">Barra a IA sem crédito</Label>
                  <p className="text-body-sm text-muted-foreground">
                    Ligado: sem saldo ou sem vínculo com o DP, a chamada de IA é recusada. Desligado
                    (medição): o gasto é registrado, mas ninguém é barrado.
                  </p>
                </div>
                <Switch
                  checked={campos.bloqueia}
                  onCheckedChange={(v) => setCampos({ ...campos, bloqueia: v })}
                />
              </div>

              {campos.carteira_ativa && campos.bloqueia && (
                <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 p-3 text-body-sm text-warning">
                  <Info className="h-4 w-4 mt-0.5" />
                  Com a carteira ligada e barrando, quem não tiver vínculo com o Departamento
                  Pessoal fica sem IA até o vínculo existir.
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="cota-padrao">Cota mensal padrão (tokens)</Label>
                  <Input
                    id="cota-padrao"
                    type="number"
                    min={0}
                    value={campos.cota_mensal_padrao_tokens}
                    onChange={(e) =>
                      setCampos({ ...campos, cota_mensal_padrao_tokens: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="teto">Teto de acúmulo (tokens)</Label>
                  <Input
                    id="teto"
                    type="number"
                    min={0}
                    value={campos.teto_acumulo_tokens}
                    onChange={(e) => setCampos({ ...campos, teto_acumulo_tokens: e.target.value })}
                    placeholder="vazio = sem teto"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="venda-x">Venda que gera crédito (R$)</Label>
                  <Input
                    id="venda-x"
                    type="number"
                    min={0}
                    step="0.01"
                    value={campos.venda_x_reais}
                    onChange={(e) => setCampos({ ...campos, venda_x_reais: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="closer">Crédito por venda — closer (tokens)</Label>
                  <Input
                    id="closer"
                    type="number"
                    min={0}
                    value={campos.venda_closer_tokens}
                    onChange={(e) => setCampos({ ...campos, venda_closer_tokens: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="sdr">Crédito por venda — SDR (tokens)</Label>
                  <Input
                    id="sdr"
                    type="number"
                    min={0}
                    value={campos.venda_sdr_tokens}
                    onChange={(e) => setCampos({ ...campos, venda_sdr_tokens: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="provedor">Provedor de IA</Label>
                  <Input
                    id="provedor"
                    value={campos.provedor}
                    onChange={(e) => setCampos({ ...campos, provedor: e.target.value })}
                    placeholder="ex: openai"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="modelo">Modelo</Label>
                  <Input
                    id="modelo"
                    value={campos.modelo}
                    onChange={(e) => setCampos({ ...campos, modelo: e.target.value })}
                    placeholder="ex: gpt-4o-mini"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Cota por cargo (tokens/mês)</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setCotasCargo([...cotasCargo, { chave: '', valor: '' }])}
                  >
                    Adicionar cargo
                  </Button>
                </div>
                {cotasCargo.map((par, i) => (
                  <div key={i} className="flex gap-2">
                    <Input
                      placeholder="cargo (ex: closer)"
                      value={par.chave}
                      onChange={(e) => {
                        const copia = [...cotasCargo];
                        copia[i] = { ...copia[i], chave: e.target.value };
                        setCotasCargo(copia);
                      }}
                    />
                    <Input
                      type="number"
                      min={0}
                      placeholder="tokens"
                      value={par.valor}
                      onChange={(e) => {
                        const copia = [...cotasCargo];
                        copia[i] = { ...copia[i], valor: e.target.value };
                        setCotasCargo(copia);
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setCotasCargo(cotasCargo.filter((_, j) => j !== i))}
                      aria-label="Remover cargo"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <Label htmlFor="motivo">Motivo da mudança (obrigatório)</Label>
                <Textarea
                  id="motivo"
                  rows={2}
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  placeholder="ex: reajuste de cota do time comercial para o 4º trimestre"
                />
              </div>

              <Button
                onClick={() => {
                  const payload = montarRegra();
                  if (payload) salvar.mutate(payload);
                }}
                disabled={salvar.isPending}
              >
                {salvar.isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Save className="mr-2 h-4 w-4" />
                )}
                Salvar nova versão da regra
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-title-sm">Colaboradores</CardTitle>
              <CardDescription>
                Competência {data?.competencia}. Exceção por pessoa vale mais que a cota do cargo.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {(data.colaboradores ?? []).length === 0 ? (
                <p className="py-6 text-center text-body-sm text-muted-foreground">
                  Nenhum colaborador sincronizado ainda. O vínculo nasce do evento{' '}
                  <code>colaborador.criado</code> do Departamento Pessoal.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Colaborador</TableHead>
                        <TableHead>Cargo</TableHead>
                        <TableHead className="text-right">Cota</TableHead>
                        <TableHead className="text-right">Saldo</TableHead>
                        <TableHead className="text-right">Gasto no mês</TableHead>
                        <TableHead>Vínculo</TableHead>
                        <TableHead className="text-right">Exceção</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.colaboradores.map((c) => (
                        <TableRow key={c.dp_colaborador_id}>
                          <TableCell className="text-body-sm">
                            {c.email ?? c.dp_colaborador_id}
                            {!c.ativo && (
                              <Badge variant="outline" className="ml-2">
                                inativo
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-body-sm">{c.cargo ?? '—'}</TableCell>
                          <TableCell className="text-right text-body-sm">{fmt(c.cota)}</TableCell>
                          <TableCell className="text-right text-body-sm font-medium">
                            {fmt(c.saldo)}
                          </TableCell>
                          <TableCell className="text-right text-body-sm">
                            {fmt(c.gasto_mes)}
                          </TableCell>
                          <TableCell>
                            <Badge variant={c.vinculado ? 'secondary' : 'outline'}>
                              {c.vinculado ? 'com login' : 'sem login'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            {excecaoAberta === c.dp_colaborador_id ? (
                              <div className="flex items-center justify-end gap-2">
                                <Input
                                  type="number"
                                  min={1}
                                  className="h-8 w-28"
                                  value={excecaoTokens}
                                  onChange={(e) => setExcecaoTokens(e.target.value)}
                                  placeholder="tokens"
                                />
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  onClick={() => salvarExcecao(c.dp_colaborador_id)}
                                  disabled={salvar.isPending}
                                  aria-label="Salvar exceção"
                                >
                                  <Check className="h-4 w-4" />
                                </Button>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  onClick={() => {
                                    setExcecaoAberta(null);
                                    setExcecaoTokens('');
                                  }}
                                  aria-label="Cancelar"
                                >
                                  <X className="h-4 w-4" />
                                </Button>
                              </div>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setExcecaoAberta(c.dp_colaborador_id);
                                  setExcecaoTokens(String(excecoes[c.dp_colaborador_id] ?? ''));
                                }}
                              >
                                {excecoes[c.dp_colaborador_id]
                                  ? `Exceção: ${fmt(excecoes[c.dp_colaborador_id])}`
                                  : 'Definir'}
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-title-sm">Pedidos de crédito extra</CardTitle>
              <CardDescription>
                {pedidosPendentes.length} pendente(s). A aprovação soma os tokens ao saldo
                imediatamente.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {pedidosPendentes.length === 0 && pedidosDecididos.length === 0 && (
                <p className="py-6 text-center text-body-sm text-muted-foreground">
                  Nenhum pedido registrado.
                </p>
              )}
              {pedidosPendentes.map((p) => (
                <div key={p.id ?? p.criado_em} className="space-y-3 rounded-lg border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-body-sm font-medium">
                        {p.email ?? p.dp_colaborador_id} pediu {fmt(p.tokens)} tokens
                      </p>
                      <p className="text-meta text-muted-foreground">
                        {fmtData(p.criado_em)} · {p.motivo ?? 'sem motivo informado'}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={() => p.id && decidir.mutate({ id: p.id, aprovar: true })}
                        disabled={decidir.isPending || !p.id}
                      >
                        <Check className="mr-2 h-4 w-4" />
                        Aprovar
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => p.id && decidir.mutate({ id: p.id, aprovar: false })}
                        disabled={decidir.isPending || !p.id}
                      >
                        <X className="mr-2 h-4 w-4" />
                        Negar
                      </Button>
                    </div>
                  </div>
                  <Input
                    placeholder="Motivo da decisão (opcional, fica registrado)"
                    value={decisaoMotivo[p.id ?? ''] ?? ''}
                    onChange={(e) =>
                      setDecisaoMotivo({ ...decisaoMotivo, [p.id ?? '']: e.target.value })
                    }
                  />
                </div>
              ))}
              {pedidosDecididos.length > 0 && (
                <div className="space-y-2 pt-2">
                  <p className="text-meta font-medium text-muted-foreground">Já decididos</p>
                  {pedidosDecididos.slice(0, 10).map((p) => (
                    <div
                      key={p.id ?? p.criado_em}
                      className="flex items-center justify-between border-b py-2 last:border-b-0"
                    >
                      <span className="text-body-sm">
                        {p.email ?? p.dp_colaborador_id} · {fmt(p.tokens)} tokens
                      </span>
                      <div className="flex items-center gap-2">
                        <Badge variant={p.situacao === 'aprovado' ? 'secondary' : 'destructive'}>
                          {p.situacao === 'aprovado' ? 'aprovado' : 'recusado'}
                        </Badge>
                        <span className="text-meta text-muted-foreground">
                          {fmtData(p.decidido_em)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-title-sm">Histórico de regras</CardTitle>
              <CardDescription>
                Últimas 20 versões, da mais recente para a mais antiga.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {(data.historico_regras ?? []).length === 0 ? (
                <p className="py-6 text-center text-body-sm text-muted-foreground">
                  Sem histórico.
                </p>
              ) : (
                <div className="space-y-2">
                  {data.historico_regras.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-b py-2 last:border-b-0"
                    >
                      <div>
                        <p className="text-body-sm">
                          Cota padrão {fmt(r.cota_mensal_padrao_tokens)} · closer{' '}
                          {fmt(r.venda_closer_tokens)} · sdr {fmt(r.venda_sdr_tokens)}
                        </p>
                        <p className="text-meta text-muted-foreground">
                          {r.motivo ?? 'sem motivo'} · {fmtData(r.criado_em)}
                        </p>
                      </div>
                      <Badge variant={r.carteira_ativa ? 'secondary' : 'outline'}>
                        {r.carteira_ativa
                          ? r.bloqueia
                            ? 'ativa, barrando'
                            : 'ativa, medindo'
                          : 'desligada'}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="flex justify-end">
            <Button variant="outline" onClick={() => refetch()}>
              Atualizar painel
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
