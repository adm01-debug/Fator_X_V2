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
  RefreshCw,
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
  DESCRICAO_CRITERIOS,
  descreverFaixa,
  faixaDoUsuario,
  metricasDaVersao,
  percentualInicial,
  separarVersoes,
  avaliarCanary,
  type VersaoPublicada,
} from '@/lib/canary/criterios';
import {
  definirTrafegoCanary,
  listarAgentes,
  metricasPorVersao,
  promoverVersao,
  reverterParaVersao,
  usuarioAtual,
} from '@/services/canaryService';

interface AgenteOpcao {
  id: string;
  name: string;
  version: number | null;
  status: string | null;
}

const JANELA_HORAS = 24;

function versaoRotulo(v: VersaoPublicada): string {
  return `v${v.version}`;
}

function percentualDeErro(v: VersaoPublicada): number {
  return v.total > 0 ? (v.erros / v.total) * 100 : 0;
}

export default function CanaryDeploymentsPage() {
  const [agentes, setAgentes] = useState<AgenteOpcao[]>([]);
  const [agentId, setAgentId] = useState<string>('');
  const [versoes, setVersoes] = useState<VersaoPublicada[]>([]);
  const [semVersao, setSemVersao] = useState(0);
  const [totalTraces, setTotalTraces] = useState(0);
  const [canaryTraffic, setCanaryTraffic] = useState<number[]>([0]);
  const [chaveUsuario, setChaveUsuario] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async (id: string) => {
    setCarregando(true);
    setErro(null);
    try {
      const {
        versoes: lista,
        semVersao: semV,
        totalTraces: total,
      } = await metricasPorVersao(id, JANELA_HORAS);
      setVersoes(lista);
      setSemVersao(semV);
      setTotalTraces(total);
      const par = separarVersoes(lista);
      setCanaryTraffic([percentualInicial(par.canary, par.estavel)]);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao carregar as métricas do canary.');
      setVersoes([]);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        const [lista, usuario] = await Promise.all([listarAgentes(), usuarioAtual()]);
        if (!ativo) return;
        setAgentes(lista);
        setChaveUsuario(usuario.id);
        const primeiro = lista[0]?.id ?? '';
        setAgentId(primeiro);
        if (primeiro) await carregar(primeiro);
        else setCarregando(false);
      } catch (e) {
        if (!ativo) return;
        setErro(e instanceof Error ? e.message : 'Falha ao listar os agentes.');
        setCarregando(false);
      }
    })();
    return () => {
      ativo = false;
    };
  }, [carregar]);

  const par = useMemo(() => separarVersoes(versoes), [versoes]);
  const canary = par.canary;
  const estavel = par.estavel;
  const veredito = useMemo(
    () =>
      canary && estavel ? avaliarCanary(metricasDaVersao(canary), metricasDaVersao(estavel)) : null,
    [canary, estavel],
  );
  const faixa = faixaDoUsuario(chaveUsuario, canaryTraffic[0]);

  const salvarTrafego = async (alvo: number) => {
    if (!agentId) return;
    setSalvando(true);
    try {
      await definirTrafegoCanary(agentId, alvo);
      toast.success(`Tráfego do canary em ${alvo}%`, {
        description: 'A fatia sorteada dos usuários passa a ver a nova versão.',
      });
    } catch (e) {
      toast.error('Não foi possível gravar o tráfego', {
        description: e instanceof Error ? e.message : 'Erro desconhecido',
      });
    } finally {
      setSalvando(false);
    }
  };

  const promover = async () => {
    if (!agentId || !canary) return;
    setSalvando(true);
    try {
      await promoverVersao(agentId, canary.version);
      setCanaryTraffic([100]);
      toast.success(`${versaoRotulo(canary)} promovida a 100%`, {
        description: 'Ela passa a ser a versão estável do agente.',
      });
      await carregar(agentId);
    } catch (e) {
      toast.error('Promoção falhou', {
        description: e instanceof Error ? e.message : 'Erro desconhecido',
      });
    } finally {
      setSalvando(false);
    }
  };

  const rollback = async () => {
    if (!agentId || !estavel) return;
    setSalvando(true);
    try {
      await reverterParaVersao(agentId, estavel.version);
      setCanaryTraffic([0]);
      toast.error('Rollback executado', {
        description: `Tráfego retornou para ${versaoRotulo(estavel)}.`,
      });
      await carregar(agentId);
    } catch (e) {
      toast.error('Rollback falhou', {
        description: e instanceof Error ? e.message : 'Erro desconhecido',
      });
    } finally {
      setSalvando(false);
    }
  };

  const semPar = !carregando && !erro && (!canary || !estavel);

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Canary Deployments"
        description={`Deploy gradual com rollback automático. Métricas reais das últimas ${JANELA_HORAS}h de execuções (agent_traces), comparando a versão estável com a canary.`}
        actions={
          <div className="flex items-center gap-2">
            <Select
              value={agentId}
              onValueChange={(v) => {
                setAgentId(v);
                void carregar(v);
              }}
            >
              <SelectTrigger className="w-[240px]" aria-label="Agente">
                <SelectValue placeholder="Escolha o agente" />
              </SelectTrigger>
              <SelectContent>
                {agentes.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              disabled={!agentId || carregando}
              onClick={() => agentId && void carregar(agentId)}
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${carregando ? 'animate-spin' : ''}`} />
              Atualizar
            </Button>
          </div>
        }
      />

      {carregando && (
        <Card>
          <CardContent className="p-6 flex items-center gap-3 text-meta text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Lendo execuções das últimas {JANELA_HORAS}
            h…
          </CardContent>
        </Card>
      )}

      {erro && !carregando && (
        <Card className="border-nexus-red/30 bg-nexus-red/5">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="flex items-center gap-3 text-meta">
              <AlertCircle className="h-5 w-5 text-nexus-red" />
              <span>{erro}</span>
            </div>
            <Button variant="outline" size="sm" onClick={() => agentId && void carregar(agentId)}>
              Tentar de novo
            </Button>
          </CardContent>
        </Card>
      )}

      {!carregando && !erro && agentes.length === 0 && (
        <Card>
          <CardContent className="p-6 text-meta text-muted-foreground">
            Nenhum agente disponível. Crie um agente para poder colocá-lo em canary.
          </CardContent>
        </Card>
      )}

      {semPar && agentes.length > 0 && (
        <Card>
          <CardContent className="p-6 space-y-2 text-meta text-muted-foreground">
            <div className="text-body-sm font-semibold text-foreground">
              Sem par de versões para comparar
            </div>
            <p>
              {versoes.length === 0
                ? 'Este agente ainda não tem versões salvas em agent_versions.'
                : `Este agente tem ${versoes.length} versão(ões) e ${totalTraces} execução(ões) nas últimas ${JANELA_HORAS}h, mas não há duas versões distintas no período. Publique uma nova versão para iniciar um canary.`}
            </p>
          </CardContent>
        </Card>
      )}

      {veredito && canary && estavel && !carregando && !erro && (
        <Card
          className={
            veredito.saudavel
              ? 'border-nexus-green/30 bg-nexus-green/5'
              : 'border-nexus-red/30 bg-nexus-red/5'
          }
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              {veredito.saudavel ? (
                <CheckCircle2 className="h-8 w-8 text-nexus-green" />
              ) : (
                <AlertCircle className="h-8 w-8 text-nexus-red" />
              )}
              <div>
                <div className="text-body-sm font-semibold">
                  {veredito.saudavel
                    ? 'Canary saudável — pronto para promover'
                    : 'Canary não está liberado para promover'}
                </div>
                <div className="text-meta text-muted-foreground mt-0.5">{veredito.motivo}</div>
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={rollback}
                disabled={salvando || canaryTraffic[0] === 0}
              >
                <RotateCcw className="h-4 w-4 mr-2" />
                Rollback
              </Button>
              <Button
                onClick={promover}
                disabled={salvando || !veredito.saudavel || canaryTraffic[0] === 100}
              >
                <ChevronUp className="h-4 w-4 mr-2" />
                Promover
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {versoes.length > 0 && !carregando && !erro && (
        <>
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
                    Estável {estavel ? versaoRotulo(estavel) : '—'}:{' '}
                    <span className="font-bold">{100 - canaryTraffic[0]}%</span>
                  </span>
                  <span>
                    Canary {canary ? versaoRotulo(canary) : '—'}:{' '}
                    <span className="font-bold text-primary">{canaryTraffic[0]}%</span>
                  </span>
                </div>
                <Slider
                  value={canaryTraffic}
                  onValueChange={setCanaryTraffic}
                  onValueCommit={(v) => void salvarTrafego(v[0] ?? 0)}
                  min={0}
                  max={100}
                  step={5}
                  disabled={salvando || !canary || !estavel}
                />
                <div className="flex gap-1 mt-3">
                  {[0, 1, 5, 10, 25, 50, 100].map((p) => (
                    <Button
                      key={p}
                      size="sm"
                      variant="outline"
                      className="h-7 text-meta flex-1"
                      disabled={salvando || !canary || !estavel}
                      onClick={() => {
                        setCanaryTraffic([p]);
                        void salvarTrafego(p);
                      }}
                    >
                      {p}%
                    </Button>
                  ))}
                </div>
                <div className="text-meta text-muted-foreground mt-2">{descreverFaixa(faixa)}</div>
              </div>

              {semVersao > 0 && (
                <div className="flex items-start gap-2 p-3 bg-muted/30 rounded text-meta text-muted-foreground">
                  <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <span>
                    {semVersao} de {totalTraces} execuções não informam a versão em{' '}
                    <code>metadata.version</code> e ficaram fora da comparação. Sem esse dado não há
                    como atribuir a execução a uma versão.
                  </span>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {versoes.slice(0, 4).map((v) => {
              const ehCanary = canary?.version === v.version;
              const ehEstavel = estavel?.version === v.version;
              const erroPct = percentualDeErro(v);
              const saude = veredito?.criterios ?? [];
              const progresso =
                ehCanary && saude.length > 0
                  ? (saude.filter((c) => !c.violado).length / saude.length) * 100
                  : Math.max(0, 100 - erroPct * 10);
              return (
                <Card key={v.version} className={ehCanary ? 'border-primary/40' : ''}>
                  <CardHeader className="pb-3 flex-row items-center justify-between">
                    <CardTitle className="text-body-sm flex items-center gap-2">
                      <Activity className="h-4 w-4" />
                      {versaoRotulo(v)}
                      <Badge
                        variant={ehEstavel ? 'default' : 'outline'}
                        className="text-meta capitalize"
                      >
                        {ehEstavel ? 'stable' : ehCanary ? 'canary' : 'histórico'}
                      </Badge>
                    </CardTitle>
                    <div className="text-2xl font-bold">
                      {ehCanary ? canaryTraffic[0] : ehEstavel ? 100 - canaryTraffic[0] : 0}%
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="grid grid-cols-3 gap-2 text-meta">
                      <div className="p-2.5 bg-muted/30 rounded">
                        <div className="text-muted-foreground">Error rate</div>
                        <div
                          className={`text-title-sm font-bold mt-0.5 ${erroPct > 1 ? 'text-nexus-red' : 'text-nexus-green'}`}
                        >
                          {erroPct.toFixed(2)}%
                        </div>
                      </div>
                      <div className="p-2.5 bg-muted/30 rounded">
                        <div className="text-muted-foreground">p95</div>
                        <div className="text-title-sm font-bold mt-0.5">
                          {v.p95_ms === null ? '—' : `${Math.round(v.p95_ms)}ms`}
                        </div>
                      </div>
                      <div className="p-2.5 bg-muted/30 rounded">
                        <div className="text-muted-foreground">CSAT</div>
                        <div className="text-title-sm font-bold mt-0.5">
                          {v.csat === null ? '—' : `${v.csat.toFixed(1)}`}
                        </div>
                      </div>
                    </div>
                    <div className="text-meta text-muted-foreground">
                      {v.total} execução(ões) · {v.erros} com erro nas últimas {JANELA_HORAS}h
                    </div>
                    <div>
                      <div className="flex justify-between text-meta mb-1">
                        <span>{ehCanary ? 'Critérios atendidos' : 'Ausência de erro'}</span>
                        <span className="font-semibold">{Math.round(progresso)}%</span>
                      </div>
                      <Progress value={Math.min(100, Math.max(0, progresso))} />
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
            <TrendingUp className="h-4 w-4" />
            Critérios de rollback automático
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-meta">
          {veredito
            ? veredito.criterios.map((c) => (
                <div
                  key={c.chave}
                  className={`flex items-center gap-2 p-2 rounded ${c.violado ? 'bg-nexus-red/10' : 'bg-muted/30'}`}
                >
                  {c.violado ? (
                    <AlertCircle className="h-3.5 w-3.5 text-nexus-red shrink-0" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 text-nexus-green shrink-0" />
                  )}
                  <span className="flex-1">
                    {c.rotulo} — {c.limite}
                  </span>
                  <span className="font-semibold">{c.atual}</span>
                </div>
              ))
            : DESCRICAO_CRITERIOS.map((c) => (
                <div key={c} className="flex items-center gap-2 p-2 bg-muted/30 rounded">
                  <CheckCircle2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  <span>{c}</span>
                </div>
              ))}
        </CardContent>
      </Card>
    </div>
  );
}
