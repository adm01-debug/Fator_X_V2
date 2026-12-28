import { useCallback, useEffect, useMemo, useState } from 'react';
import { Trophy, Play, Pause, BarChart3, Zap, Loader2, AlertCircle, RefreshCw } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PageHeader } from '@/components/shared/PageHeader';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  promptExperimentService,
  type ExperimentStats,
  type PromptExperiment,
} from '@/services/promptExperimentService';
import { useWorkspaceId } from '@/hooks/use-data';

/**
 * A tela tinha duas variantes fixas no codigo (1247 e 1183 runs, conversao
 * 12,4% / 18,7%, confianca 94,2%) e um botao "Promover" que so dava toast. Os
 * numeros agora vem de `compute_experiment_stats` (RPC que so conta medicao
 * real) e a promocao chama `promote_experiment_winner`.
 */

const CRITERIOS_PADRAO = { confianca: 95, amostras: 1000, lift: 5 };

function metricasDaVariante(
  stats: ExperimentStats['variant_a'],
  metrica: ExperimentStats['metric'],
) {
  const valor =
    metrica === 'quality'
      ? stats.avg_quality
      : metrica === 'latency'
        ? stats.avg_latency_ms
        : metrica === 'cost'
          ? stats.avg_cost_cents
          : stats.success_rate;
  return valor;
}

function rotuloDaMetrica(metrica: ExperimentStats['metric']): string {
  if (metrica === 'quality') return 'Qualidade média';
  if (metrica === 'latency') return 'Latência média (ms)';
  if (metrica === 'cost') return 'Custo médio (centavos)';
  return 'Taxa de sucesso';
}

/** Ganho percentual do candidato sobre a outra variante; em latência e custo, menor é melhor. */
function liftDoCandidato(stats: ExperimentStats): number | null {
  const a = metricasDaVariante(stats.variant_a, stats.metric);
  const b = metricasDaVariante(stats.variant_b, stats.metric);
  const [candidato, outra] = stats.winner_candidate === 'a' ? [a, b] : [b, a];
  if (!outra) return null;
  const variacao = ((candidato - outra) / Math.abs(outra)) * 100;
  return stats.metric === 'latency' || stats.metric === 'cost' ? -variacao : variacao;
}

export default function PromptABTestPage() {
  const { data: workspaceId, isLoading: carregandoWorkspace } = useWorkspaceId();
  const workspace = workspaceId ? { id: workspaceId } : null;
  const [experimentos, setExperimentos] = useState<PromptExperiment[]>([]);
  const [experimentoId, setExperimentoId] = useState<string>('');
  const [stats, setStats] = useState<ExperimentStats | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [criterios, setCriterios] = useState(CRITERIOS_PADRAO);

  const experimento = useMemo(
    () => experimentos.find((e) => e.id === experimentoId) ?? null,
    [experimentos, experimentoId],
  );

  const carregarStats = useCallback(async (id: string) => {
    setStats(null);
    try {
      const s = await promptExperimentService.getStats(id);
      setStats(s);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao calcular as estatísticas do experimento.');
    }
  }, []);

  useEffect(() => {
    if (carregandoWorkspace) return;
    if (!workspace?.id) {
      setCarregando(false);
      setExperimentos([]);
      return;
    }
    let ativo = true;
    (async () => {
      setCarregando(true);
      setErro(null);
      try {
        const lista = await promptExperimentService.list(workspace.id);
        if (!ativo) return;
        setExperimentos(lista);
        const primeiro = lista[0]?.id ?? '';
        setExperimentoId(primeiro);
        if (primeiro) await carregarStats(primeiro);
      } catch (e) {
        if (!ativo) return;
        setErro(e instanceof Error ? e.message : 'Falha ao listar os experimentos.');
      } finally {
        if (ativo) setCarregando(false);
      }
    })();
    return () => {
      ativo = false;
    };
  }, [workspace?.id, carregandoWorkspace, carregarStats]);

  const trocarStatus = async (status: 'running' | 'paused') => {
    if (!experimento) return;
    setSalvando(true);
    try {
      await promptExperimentService.setStatus(experimento.id, status);
      setExperimentos((prev) => prev.map((e) => (e.id === experimento.id ? { ...e, status } : e)));
      toast.success(status === 'running' ? 'Experimento retomado' : 'Experimento pausado');
    } catch (e) {
      toast.error('Não foi possível mudar o status', {
        description: e instanceof Error ? e.message : 'Erro desconhecido',
      });
    } finally {
      setSalvando(false);
    }
  };

  const promover = async (variante: 'a' | 'b') => {
    if (!experimento) return;
    setSalvando(true);
    try {
      await promptExperimentService.promoteWinner(experimento.id, variante);
      toast.success(`Variante ${variante.toUpperCase()} registrada como vencedora`, {
        description: 'O experimento foi encerrado. O prompt do agente não muda sozinho.',
      });
      await carregarStats(experimento.id);
    } catch (e) {
      toast.error('Promoção falhou', {
        description: e instanceof Error ? e.message : 'Erro desconhecido',
      });
    } finally {
      setSalvando(false);
    }
  };

  const rodando = experimento?.status === 'running';
  const totalRuns = stats ? stats.variant_a.runs + stats.variant_b.runs : 0;
  const lift = stats ? liftDoCandidato(stats) : null;
  const liftOk = lift !== null && lift >= criterios.lift;
  const podePromover =
    Boolean(stats?.significant) &&
    totalRuns >= criterios.amostras &&
    liftOk &&
    experimento?.status !== 'completed';

  const variantes =
    stats && experimento
      ? ([
          {
            id: 'a' as const,
            nome: experimento.variant_a_label || 'Variante A',
            dados: stats.variant_a,
            split: experimento.traffic_split,
          },
          {
            id: 'b' as const,
            nome: experimento.variant_b_label || 'Variante B',
            dados: stats.variant_b,
            split: 100 - experimento.traffic_split,
          },
        ] as const)
      : [];

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="A/B Testing de Prompts"
        description="Experimentos reais de prompt: os números vêm de compute_experiment_stats, que só conta execuções medidas."
        actions={
          <div className="flex items-center gap-2">
            <Select
              value={experimentoId}
              onValueChange={(v) => {
                setExperimentoId(v);
                void carregarStats(v);
              }}
            >
              <SelectTrigger className="w-[260px]" aria-label="Experimento">
                <SelectValue placeholder="Escolha o experimento" />
              </SelectTrigger>
              <SelectContent>
                {experimentos.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.name ?? 'Experimento sem nome'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              disabled={!experimentoId || carregando}
              onClick={() => experimentoId && void carregarStats(experimentoId)}
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${carregando ? 'animate-spin' : ''}`} />
              Atualizar
            </Button>
          </div>
        }
      />

      {erro && !carregando && (
        <Card className="border-nexus-red/30 bg-nexus-red/5">
          <CardContent className="p-4 flex items-center gap-3 text-meta">
            <AlertCircle className="h-5 w-5 text-nexus-red" />
            <span className="flex-1">{erro}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => experimentoId && void carregarStats(experimentoId)}
            >
              Tentar de novo
            </Button>
          </CardContent>
        </Card>
      )}

      {(carregando || carregandoWorkspace) && (
        <Card>
          <CardContent className="p-6 flex items-center gap-3 text-meta text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Calculando estatísticas do experimento…
          </CardContent>
        </Card>
      )}

      {!carregando && !carregandoWorkspace && experimentos.length === 0 && (
        <Card>
          <CardContent className="p-6 space-y-3">
            <div className="text-body-sm font-semibold">Nenhum experimento criado ainda</div>
            <p className="text-meta text-muted-foreground">
              Um experimento compara duas versões do prompt do mesmo agente e mede qual entrega mais
              qualidade, velocidade ou sucesso.
            </p>
            <Button asChild variant="outline">
              <Link to="/prompts/experiments">Criar experimento</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {!carregando && experimento && stats && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card>
              <CardContent className="p-4">
                <div className="text-meta text-muted-foreground">Status</div>
                <div className="text-title-sm font-bold mt-1 flex items-center gap-2">
                  {rodando ? (
                    <>
                      <div className="h-2 w-2 rounded-full bg-nexus-green animate-pulse" />
                      Rodando
                    </>
                  ) : experimento.status === 'completed' ? (
                    'Concluído'
                  ) : experimento.status === 'draft' ? (
                    'Rascunho'
                  ) : (
                    'Pausado'
                  )}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-meta text-muted-foreground">Total runs</div>
                <div className="text-2xl font-bold">{totalRuns.toLocaleString('pt-BR')}</div>
                {stats.excluded_runs > 0 && (
                  <div className="text-meta text-muted-foreground">
                    {stats.excluded_runs} excluída(s) por não serem medição real
                  </div>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-meta text-muted-foreground">Significância</div>
                <div
                  className={`text-2xl font-bold ${stats.significant ? 'text-nexus-green' : 'text-muted-foreground'}`}
                >
                  {stats.significant ? 'Sim' : 'Ainda não'}
                </div>
                <div className="text-meta text-muted-foreground">
                  p = {stats.p_value.toFixed(4)} · z = {stats.z_score.toFixed(2)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-meta text-muted-foreground">Métrica do experimento</div>
                <div className="text-title-sm font-bold mt-1">{rotuloDaMetrica(stats.metric)}</div>
              </CardContent>
            </Card>
          </div>

          <Card className={podePromover ? 'border-nexus-green/30 bg-nexus-green/5' : ''}>
            <CardContent className="flex flex-col gap-2 sm:flex-row sm:items-center justify-between">
              <div className="flex items-center gap-3">
                <Trophy
                  className={`h-8 w-8 ${podePromover ? 'text-nexus-green' : 'text-muted-foreground'}`}
                />
                <div>
                  <div className="text-body-sm font-semibold">
                    {stats.significant
                      ? `Candidato a vencedor: Variante ${stats.winner_candidate.toUpperCase()}`
                      : 'Sem diferença estatística ainda'}
                  </div>
                  <div className="text-meta text-muted-foreground mt-0.5">
                    {stats.significant
                      ? podePromover
                        ? 'Critérios atendidos: pode encerrar com esta variante.'
                        : experimento.status === 'completed'
                          ? 'Experimento já concluído.'
                          : totalRuns < criterios.amostras
                            ? `Promoção bloqueada: são necessárias ${criterios.amostras} execuções medidas (há ${totalRuns}).`
                            : `Promoção bloqueada: ganho de ${lift === null ? '—' : `${lift.toFixed(1)}%`}, abaixo do mínimo de ${criterios.lift}%.`
                      : totalRuns === 0
                        ? 'Sem execuções medidas ainda. Com o experimento rodando, cada conversa com o agente é sorteada entre as variantes e contada aqui.'
                        : `Execuções medidas até agora: ${totalRuns.toLocaleString('pt-BR')}.`}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={salvando}
                  onClick={() => void trocarStatus(rodando ? 'paused' : 'running')}
                >
                  {rodando ? (
                    <>
                      <Pause className="h-4 w-4 mr-2" />
                      Pausar
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 mr-2" />
                      Retomar
                    </>
                  )}
                </Button>
                <Button
                  disabled={salvando || !podePromover}
                  onClick={() => void promover(stats.winner_candidate)}
                >
                  <Zap className="h-4 w-4 mr-2" />
                  Encerrar com {stats.winner_candidate.toUpperCase()}
                </Button>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {variantes.map((v) => {
              const valor = metricasDaVariante(v.dados, stats.metric);
              const maximo = Math.max(
                metricasDaVariante(stats.variant_a, stats.metric),
                metricasDaVariante(stats.variant_b, stats.metric),
                1,
              );
              return (
                <Card
                  key={v.id}
                  className={
                    stats.winner_candidate === v.id && stats.significant
                      ? 'border-nexus-green/50'
                      : ''
                  }
                >
                  <CardHeader className="pb-3 flex-row items-center justify-between">
                    <CardTitle className="text-body-sm flex items-center gap-2">
                      <Badge className="text-meta">{v.id.toUpperCase()}</Badge>
                      {v.nome}
                      {stats.winner_candidate === v.id && stats.significant && (
                        <Trophy className="h-4 w-4 text-nexus-green" />
                      )}
                    </CardTitle>
                    <Badge variant="outline">{v.split}% do tráfego</Badge>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 gap-3 text-meta">
                      <div className="p-2.5 bg-muted/30 rounded">
                        <div className="text-muted-foreground">Runs</div>
                        <div className="text-title-sm font-bold mt-0.5">
                          {v.dados.runs.toLocaleString('pt-BR')}
                        </div>
                      </div>
                      <div className="p-2.5 bg-muted/30 rounded">
                        <div className="text-muted-foreground">Taxa de sucesso</div>
                        <div className="text-title-sm font-bold mt-0.5">
                          {(v.dados.success_rate * (v.dados.success_rate <= 1 ? 100 : 1)).toFixed(
                            1,
                          )}
                          %
                        </div>
                      </div>
                      <div className="p-2.5 bg-muted/30 rounded">
                        <div className="text-muted-foreground">Latência média</div>
                        <div className="text-title-sm font-bold mt-0.5">
                          {Math.round(v.dados.avg_latency_ms)}ms
                        </div>
                      </div>
                      <div className="p-2.5 bg-muted/30 rounded">
                        <div className="text-muted-foreground">Custo médio</div>
                        <div className="text-title-sm font-bold mt-0.5">
                          {(v.dados.avg_cost_cents / 100).toFixed(4)}
                        </div>
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-meta mb-1">
                        <span>{rotuloDaMetrica(stats.metric)}</span>
                        <span className="font-semibold">{valor.toFixed(2)}</span>
                      </div>
                      <Progress value={Math.min(100, (valor / maximo) * 100)} />
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-body-sm flex items-center gap-2">
            <BarChart3 className="h-4 w-4" />
            Critérios de promoção
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-3 text-meta">
          <div className="p-3 bg-muted/30 rounded">
            <Label className="text-meta">Significância exigida</Label>
            <div className="mt-1.5 text-title-sm font-bold">{criterios.confianca}%</div>
            <div className="text-muted-foreground">
              O p-valor vem do servidor; este número só orienta a leitura.
            </div>
          </div>
          <div className="p-3 bg-muted/30 rounded">
            <Label className="text-meta">Mínimo de samples</Label>
            <Input
              type="number"
              min={1}
              value={criterios.amostras}
              onChange={(e) =>
                setCriterios((c) => ({ ...c, amostras: Number(e.target.value) || 1 }))
              }
              className="h-7 mt-1.5"
            />
          </div>
          <div className="p-3 bg-muted/30 rounded">
            <Label className="text-meta">Lift mínimo (%)</Label>
            <div className="flex items-center gap-2 mt-1.5">
              <Input
                type="number"
                min={0}
                value={criterios.lift}
                onChange={(e) => setCriterios((c) => ({ ...c, lift: Number(e.target.value) || 0 }))}
                className="h-7 w-20"
              />
              <span className="text-muted-foreground">%</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
