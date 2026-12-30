import { useQuery } from '@tanstack/react-query';
import { asJson, rpcCall } from '@/lib/supabaseExtended';
import { useWorkspaceId } from '@/hooks/use-data';
import { PageHeader } from '@/components/shared/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AlertTriangle, Activity, RefreshCw } from 'lucide-react';

// E761 / etapa 026 do plano de IA: painel de saude da porta de modelo.
// "No ar" e a ultima requisicao registrada em `edge_invocations`; taxa de erro e tempo de resposta
// saem da mesma fonte. Sem requisicao na janela o painel diz "sem medicao" — mostrar 0% esconderia
// que a porta nao esta sendo usada.

interface SaudeDaPorta {
  medido: boolean;
  horas: number;
  desde: string;
  requisicoes: number;
  erros: number;
  taxa_de_erro_pct: number | null;
  latencia_media_ms: number | null;
  latencia_p95_ms: number | null;
  ultima_requisicao: string | null;
  por_status: Record<string, number>;
  requisicoes_com_espaco: number;
  espaco: string | null;
  teto_mensal_usd: number | null;
  limiar_de_aviso_pct: number | null;
  gasto_do_mes_usd: number;
  ultimo_consumo: string | null;
}

const JANELAS = [24, 72, 168, 720];

const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR') : 'nunca');

const usd = (v: number | null) => (v === null ? 'sem teto' : `US$ ${v.toFixed(2)}`);

function Indicador({
  titulo,
  valor,
  detalhe,
  alerta,
}: {
  titulo: string;
  valor: string;
  detalhe?: string;
  alerta?: boolean;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-body-sm font-medium text-muted-foreground">{titulo}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className={`text-2xl font-semibold ${alerta ? 'text-destructive' : ''}`}>{valor}</div>
        {detalhe ? <p className="mt-1 text-meta text-muted-foreground">{detalhe}</p> : null}
      </CardContent>
    </Card>
  );
}

export default function PortaDeModeloSaudePage() {
  const { data: workspaceId } = useWorkspaceId();
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['porta-de-modelo-saude', workspaceId],
    queryFn: async () => {
      // A funcao e nova e ainda nao esta nos tipos gerados: `rpcCall`/`asJson` sao o
      // caminho nomeado do repositorio para RPC fora do schema.
      const { data: r, error: e } = await rpcCall('porta_de_modelo_saude', {
        p_horas: 24,
        p_workspace_id: workspaceId,
      });
      if (e) throw new Error(e.message);
      return asJson(r) as SaudeDaPorta;
    },
    refetchInterval: 60_000,
  });

  const semMedicao = data && !data.medido;
  const alertaDeErro = !!data && data.medido && (data.taxa_de_erro_pct ?? 0) >= 20;
  const alertaDoTeto =
    !!data && data.teto_mensal_usd !== null && data.gasto_do_mes_usd >= data.teto_mensal_usd;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Saúde da porta"
        description="No ar, taxa de erro e tempo de resposta da porta de modelo (llm-gateway) na janela de 24 horas."
        actions={
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        }
      />

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : isError ? (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Não foi possível medir</AlertTitle>
          <AlertDescription>
            {error instanceof Error ? error.message : 'Falha ao ler a saúde da porta.'} Se você não
            é administrador deste espaço, o painel fica restrito.
          </AlertDescription>
        </Alert>
      ) : semMedicao ? (
        <Alert>
          <Activity className="h-4 w-4" />
          <AlertTitle>Sem medição nas últimas {data.horas} horas</AlertTitle>
          <AlertDescription>
            Nenhuma chamada passou pela porta neste período. Isso não é "zero erros": é ausência de
            medição. A última invocação registrada foi em {quando(data.ultima_requisicao)}.
          </AlertDescription>
        </Alert>
      ) : data ? (
        <>
          {alertaDeErro || alertaDoTeto ? (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Atenção do dono</AlertTitle>
              <AlertDescription>
                {alertaDeErro
                  ? `Taxa de erro em ${data.taxa_de_erro_pct}% (${data.erros} de ${data.requisicoes}). `
                  : ''}
                {alertaDoTeto
                  ? `Gasto do mês (US$ ${data.gasto_do_mes_usd.toFixed(2)}) atingiu o teto de ${usd(data.teto_mensal_usd)}.`
                  : ''}
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Indicador
              titulo="No ar"
              valor={data.medido ? 'Sim' : 'Não'}
              detalhe={`Última requisição: ${quando(data.ultima_requisicao)}`}
            />
            <Indicador
              titulo="Taxa de erro"
              valor={`${data.taxa_de_erro_pct ?? 0}%`}
              detalhe={`${data.erros} de ${data.requisicoes} chamadas`}
              alerta={alertaDeErro}
            />
            <Indicador
              titulo="Tempo de resposta (média)"
              valor={`${data.latencia_media_ms ?? 0} ms`}
              detalhe={`p95: ${data.latencia_p95_ms ?? 0} ms`}
            />
            <Indicador
              titulo="Gasto do mês"
              valor={`US$ ${data.gasto_do_mes_usd.toFixed(2)}`}
              detalhe={`Teto: ${usd(data.teto_mensal_usd)} · último consumo: ${quando(data.ultimo_consumo)}`}
              alerta={alertaDoTeto}
            />
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-body-sm font-medium">Respostas por código</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {Object.entries(data.por_status).length === 0 ? (
                <span className="text-body-sm text-muted-foreground">sem medição</span>
              ) : (
                Object.entries(data.por_status)
                  .sort(([a], [b]) => Number(a) - Number(b))
                  .map(([codigo, n]) => (
                    <Badge
                      key={codigo}
                      variant={Number(codigo) >= 400 ? 'destructive' : 'secondary'}
                    >
                      {codigo}: {n}
                    </Badge>
                  ))
              )}
            </CardContent>
          </Card>

          <p className="text-meta text-muted-foreground">
            Janela de {data.horas} horas desde {quando(data.desde)}. O recorte por espaço usa as
            chamadas que trouxeram o espaço no registro ({data.requisicoes_com_espaco} de{' '}
            {data.requisicoes}); o restante é chamada de serviço, sem dono identificado.
          </p>
          <div className="flex flex-wrap gap-2">
            {JANELAS.map((h) => (
              <Badge key={h} variant={h === data.horas ? 'default' : 'outline'}>
                {h === 720 ? '30 dias' : `${h}h`}
              </Badge>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
