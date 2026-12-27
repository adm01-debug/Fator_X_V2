import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  GitMerge,
  TrendingUp,
  AlertCircle,
  RotateCcw,
  ChevronUp,
  Activity,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Slider } from '@/components/ui/slider';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PageHeader } from '@/components/shared/PageHeader';
import { toast } from 'sonner';
import {
  definirTrafegoCanary,
  listarAgentes,
  metricasPorVersao,
  promoverVersao,
  reverterParaVersao,
} from '@/services/canaryService';
import {
  DESCRICAO_CRITERIOS,
  MINIMO_DE_EXECUCOES,
  avaliarCanary,
  percentualInicial,
  separarVersoes,
  type VersaoPublicada,
} from '@/lib/canary/criterios';

interface LinhaDeVersao {
  version: string;
  traffic: number;
  status: 'stable' | 'canary' | 'rolling-back';
  errorRate: number;
  p95Latency: number;
  /** `null` = nenhuma avaliacao na janela. */
  satisfaction: number | null;
}

export default function CanaryDeploymentsPage() {
  const [agentes, setAgentes] = useState<
    Array<{ id: string; name: string; version: number | null }>
  >([]);
  const [agentId, setAgentId] = useState<string>('');
  const [versoes, setVersoes] = useState<VersaoPublicada[]>([]);
  const [semVersao, setSemVersao] = useState(0);
  const [canaryTraffic, setCanaryTraffic] = useState([10]);
  const [autoPromote, setAutoPromote] = useState(true);
  const [carregando, setCarregando] = useState(true);
  const [agindo, setAgindo] = useState(false);

  useEffect(() => {
    let vivo = true;
    listarAgentes()
      .then((lista) => {
        if (!vivo) return;
        setAgentes(lista);
        if (lista.length > 0) setAgentId((atual) => atual || lista[0].id);
      })
      .catch((err: unknown) => toast.error('Falha ao listar agentes', { description: String(err) }))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
  }, []);

  const recarregar = useCallback(async () => {
    if (!agentId) return;
    setCarregando(true);
    try {
      const { versoes: lidas, semVersao: sem } = await metricasPorVersao(agentId);
      setVersoes(lidas);
      setSemVersao(sem);
      const { estavel, canary } = separarVersoes(lidas);
      setCanaryTraffic([percentualInicial(canary, estavel)]);
    } catch (err) {
      toast.error('Falha ao ler metricas das versoes', { description: String(err) });
    } finally {
      setCarregando(false);
    }
  }, [agentId]);

  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  const { estavel, canary } = useMemo(() => separarVersoes(versoes), [versoes]);
  const veredito = useMemo(
    () =>
      canary && estavel
        ? avaliarCanary(
            {
              version: canary.version,
              total: canary.total,
              erros: canary.erros,
              p95_ms: canary.p95_ms ?? 0,
              csat: canary.csat,
            },
            {
              version: estavel.version,
              total: estavel.total,
              erros: estavel.erros,
              p95_ms: estavel.p95_ms ?? 0,
              csat: estavel.csat,
            },
          )
        : null,
    [canary, estavel],
  );
  const semAmostraSuficiente = Boolean(
    canary &&
    estavel &&
    (canary.total < MINIMO_DE_EXECUCOES || estavel.total < MINIMO_DE_EXECUCOES),
  );
  const isCanaryHealthy = Boolean(veredito?.saudavel) && !semAmostraSuficiente;

  const deployments: LinhaDeVersao[] = useMemo(() => {
    const linhas: LinhaDeVersao[] = [];
    if (estavel) {
      linhas.push({
        version: `v${estavel.version}`,
        traffic: canary ? Math.max(0, 100 - canaryTraffic[0]) : 100,
        status: 'stable',
        errorRate: estavel.total > 0 ? Math.round((estavel.erros / estavel.total) * 1000) / 10 : 0,
        p95Latency: estavel.p95_ms ?? 0,
        satisfaction: estavel.csat === null ? null : Math.round(estavel.csat),
      });
    }
    if (canary) {
      linhas.push({
        version: `v${canary.version}`,
        traffic: canaryTraffic[0],
        status: 'canary',
        errorRate: canary.total > 0 ? Math.round((canary.erros / canary.total) * 1000) / 10 : 0,
        p95Latency: canary.p95_ms ?? 0,
        satisfaction: canary.csat === null ? null : Math.round(canary.csat),
      });
    }
    return linhas;
  }, [estavel, canary, canaryTraffic]);

  const promover = async () => {
    if (!canary) return;
    setAgindo(true);
    try {
      await promoverVersao(agentId, canary.version);
      toast.success(`v${canary.version} promovido a 100%`, {
        description: 'Rollout completo. Versao anterior arquivada.',
      });
      await recarregar();
    } catch (err) {
      toast.error('Falha ao promover', { description: String(err) });
    } finally {
      setAgindo(false);
    }
  };

  const rollback = async () => {
    if (!estavel) return;
    setAgindo(true);
    try {
      await reverterParaVersao(agentId, estavel.version);
      toast.error('Rollback executado', {
        description: `Trafego retornou para v${estavel.version}`,
      });
      await recarregar();
    } catch (err) {
      toast.error('Falha no rollback', { description: String(err) });
    } finally {
      setAgindo(false);
    }
  };

  const aplicarTrafego = async (valor: number) => {
    setCanaryTraffic([valor]);
    try {
      await definirTrafegoCanary(agentId, valor);
    } catch (err) {
      toast.error('Falha ao gravar o trafego', { description: String(err) });
    }
  };

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Canary Deployments"
        description="Deploy gradual com rollback automático. Compare métricas entre versão estável e canary em tempo real."
      />
      <div className="flex flex-wrap items-center gap-3">
        <Select value={agentId} onValueChange={setAgentId}>
          <SelectTrigger className="w-[320px]">
            <SelectValue placeholder="Selecione o agente" />
          </SelectTrigger>
          <SelectContent>
            {agentes.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.name}
                {a.version !== null ? ` (v${a.version})` : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void recarregar()}
          disabled={!agentId || carregando}
        >
          {carregando ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <RotateCcw className="h-4 w-4 mr-2" />
          )}
          Recarregar
        </Button>
        {semVersao > 0 && (
          <span className="text-meta text-muted-foreground">
            {semVersao} execucoes sem versao identificada na janela
          </span>
        )}
      </div>

      {!carregando && !canary && (
        <Card>
          <CardContent className="p-6 text-meta text-muted-foreground flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            Nenhuma versao canary publicada para este agente. Publique uma versao nova em Agent
            Versions para comecar o rollout gradual.
          </CardContent>
        </Card>
      )}

      <Card
        className={
          isCanaryHealthy
            ? 'border-nexus-green/30 bg-nexus-green/5'
            : 'border-nexus-red/30 bg-nexus-red/5'
        }
      >
        <CardContent className="flex flex-col gap-2 sm:flex-row sm:items-center justify-between">
          <div className="flex items-center gap-3">
            {isCanaryHealthy ? (
              <CheckCircle2 className="h-8 w-8 text-nexus-green" />
            ) : (
              <AlertCircle className="h-8 w-8 text-nexus-red" />
            )}
            <div>
              <div className="text-body-sm font-semibold">
                {!veredito
                  ? 'Sem canary ativo: apenas a versao estavel esta no ar'
                  : semAmostraSuficiente
                    ? `Amostra insuficiente: minimo de ${MINIMO_DE_EXECUCOES} execucoes por versao na janela de 24h`
                    : isCanaryHealthy
                      ? 'Canary saudavel e pronto para promover'
                      : `Canary degradado: ${veredito.motivo}`}
              </div>
              <div className="text-meta text-muted-foreground mt-0.5">
                Error rate:{' '}
                {canary?.total ? Math.round((canary.erros / canary.total) * 1000) / 10 : 0}% (vs{' '}
                {estavel?.total ? Math.round((estavel.erros / estavel.total) * 1000) / 10 : 0}%) |
                Latencia p95: {canary?.p95_ms ?? 0}ms (vs {estavel?.p95_ms ?? 0}ms)
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => void rollback()} disabled={!estavel || agindo}>
              <RotateCcw className="h-4 w-4 mr-2" />
              Rollback
            </Button>
            <Button
              onClick={() => void promover()}
              disabled={!canary || !isCanaryHealthy || agindo}
            >
              <ChevronUp className="h-4 w-4 mr-2" />
              Promover
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-body-sm flex items-center gap-2">
            <GitMerge className="h-4 w-4" />
            Distribuição de tráfego
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <div className="flex justify-between text-meta mb-2">
              <span>
                Stable v{estavel?.version ?? '?'}:{' '}
                <span className="font-bold">{canary ? 100 - canaryTraffic[0] : 100}%</span>
              </span>
              <span>
                Canary v{canary?.version ?? '?'}:{' '}
                <span className="font-bold text-primary">{canary ? canaryTraffic[0] : 0}%</span>
              </span>
            </div>
            <Slider
              value={canaryTraffic}
              onValueChange={setCanaryTraffic}
              onValueCommit={(v) => void aplicarTrafego(v[0] ?? 0)}
              min={0}
              max={100}
              step={5}
              disabled={!canary}
            />
            <div className="flex gap-1 mt-3">
              {[1, 5, 10, 25, 50, 100].map((p) => (
                <Button
                  key={p}
                  size="sm"
                  variant="outline"
                  className="h-7 text-meta flex-1"
                  disabled={!canary}
                  onClick={() => void aplicarTrafego(p)}
                >
                  {p}%
                </Button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between p-3 bg-muted/30 rounded text-meta">
            <span>Auto-promote se canary saudável por &gt; 30 min</span>
            <Button
              size="sm"
              variant={autoPromote ? 'default' : 'outline'}
              onClick={() => setAutoPromote(!autoPromote)}
            >
              {autoPromote ? 'Ativado' : 'Desativado'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {deployments.map((d) => (
          <Card key={d.version} className={d.status === 'canary' ? 'border-primary/40' : ''}>
            <CardHeader className="pb-3 flex-row items-center justify-between">
              <CardTitle className="text-body-sm flex items-center gap-2">
                <Activity className="h-4 w-4" />
                {d.version}
                <Badge
                  variant={d.status === 'stable' ? 'default' : 'outline'}
                  className="text-meta capitalize"
                >
                  {d.status}
                </Badge>
              </CardTitle>
              <div className="text-2xl font-bold">{d.traffic}%</div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-3 gap-2 text-meta">
                <div className="p-2.5 bg-muted/30 rounded">
                  <div className="text-muted-foreground">Error rate</div>
                  <div
                    className={`text-title-sm font-bold mt-0.5 ${d.errorRate > 1 ? 'text-nexus-red' : 'text-nexus-green'}`}
                  >
                    {d.errorRate}%
                  </div>
                </div>
                <div className="p-2.5 bg-muted/30 rounded">
                  <div className="text-muted-foreground">p95</div>
                  <div className="text-title-sm font-bold mt-0.5">{d.p95Latency}ms</div>
                </div>
                <div className="p-2.5 bg-muted/30 rounded">
                  <div className="text-muted-foreground">CSAT</div>
                  <div className="text-title-sm font-bold mt-0.5">
                    {d.satisfaction === null ? 'Sem dado' : `${d.satisfaction}%`}
                  </div>
                </div>
              </div>
              <div>
                <div className="flex justify-between text-meta mb-1">
                  <span>Saúde geral</span>
                  <span className="font-semibold">
                    {d.satisfaction === null ? 'Sem dado' : `${d.satisfaction}%`}
                  </span>
                </div>
                <Progress value={d.satisfaction ?? 0} />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-body-sm flex items-center gap-2">
            <TrendingUp className="h-4 w-4" />
            Critérios de rollback automático
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-meta">
          {DESCRICAO_CRITERIOS.map((descricao, indice) => {
            const violado = veredito?.criterios[indice]?.violado;
            return (
              <div key={descricao} className="flex items-center gap-2 p-2 bg-muted/30 rounded">
                {violado ? (
                  <AlertCircle className="h-3.5 w-3.5 text-nexus-red shrink-0" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-nexus-green shrink-0" />
                )}
                <span className="flex-1">{descricao}</span>
                {veredito && (
                  <span className="font-semibold">{veredito.criterios[indice]?.atual ?? ''}</span>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
