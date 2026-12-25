/**
 * Nexus — Fatos Institucionais (Super Cérebro)
 *
 * Fecha o trabalho parcial de `src/config/auto-facts.ts`, que existia sem
 * consumidor desde a foto de 29/11. Cada fato calculado vem da contagem real da
 * entidade no DataHub; entidade que falha aparece como "indisponível" com o
 * erro medido, nunca com número inventado.
 */
import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { AlertTriangle, CheckCircle2, Database, RefreshCw } from 'lucide-react';
import {
  consultarFatosDeConfiguracoes,
  consultarFatosInstitucionais,
  fatosAguardandoFonte,
  ROTULOS_DOMINIO,
  type FatoInstitucional,
} from '@/services/autoFactsService';
import { logger } from '@/lib/logger';

const DOMINIOS = ['comercial', 'compras', 'logistica', 'rh', 'produtos', 'financeiro'];

export function AutoFactsTab() {
  const [fatos, setFatos] = useState<FatoInstitucional[]>([]);
  const [fatosConfig, setFatosConfig] = useState<FatoInstitucional[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroGeral, setErroGeral] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErroGeral(null);
    try {
      const [calculados, configuracoes] = await Promise.all([
        consultarFatosInstitucionais(),
        consultarFatosDeConfiguracoes().catch((error) => {
          logger.error('Falha ao ler config_regras_negocio', error);
          return [] as FatoInstitucional[];
        }),
      ]);
      setFatos(calculados);
      setFatosConfig(configuracoes);
    } catch (error) {
      setErroGeral(error instanceof Error ? error.message : String(error));
      logger.error('Falha ao carregar fatos institucionais', error);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const todos = [...fatos, ...fatosConfig];
  const disponiveis = todos.filter((f) => f.status === 'ok').length;
  const pendentes = fatosConfig.length === 0 ? fatosAguardandoFonte() : [];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-title-sm flex items-center gap-2">
              <Database className="h-4 w-4" className="h-4 w-4 text-primary" /> Fatos institucionais
            </CardTitle>
            <p className="text-meta text-muted-foreground mt-1">
              Contagens lidas do DataHub e regras lidas de config_regras_negocio, uma consulta
              cada. Fato sem resposta fica marcado como indisponível com o motivo medido.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void carregar()} disabled={carregando}>
            <RefreshCw className="h-4 w-4" className={`h-3.5 w-3.5 mr-1.5 ${carregando ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {carregando && todos.length === 0 && (
            <div
              className="space-y-2"
              aria-busy="true"
              aria-label="Carregando fatos institucionais"
            >
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton className="h-4 w-4" key={i} className="h-10 w-full" />
              ))}
            </div>
          )}

          {erroGeral && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-meta flex items-start gap-2">
              <AlertTriangle className="h-4 w-4" className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-foreground">Não foi possível consultar o DataHub</p>
                <p className="text-muted-foreground">{erroGeral}</p>
              </div>
            </div>
          )}

          {!carregando && todos.length === 0 && !erroGeral && (
            <p className="text-meta text-muted-foreground">Nenhum fato calculado configurado.</p>
          )}

          {todos.length > 0 && (
            <div className="space-y-5">
              {DOMINIOS.map((dominio) => {
                const doDominio = todos.filter((f) => f.domain === dominio);
                if (doDominio.length === 0) return null;
                return (
                  <div key={dominio} className="space-y-2">
                    <p className="text-meta font-medium text-muted-foreground uppercase tracking-wide">
                      {ROTULOS_DOMINIO[dominio] ?? dominio}
                    </p>
                    {doDominio.map((fato) => (
                      <div
                        key={fato.origem}
                        className="flex items-start justify-between gap-3 rounded-lg border border-border/40 bg-secondary/20 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-body-sm text-foreground">{fato.fact}</p>
                          <p className="text-meta text-muted-foreground">{fato.origem}</p>
                          {fato.erro && (
                            <p className="text-meta text-destructive/90 break-words">{fato.erro}</p>
                          )}
                        </div>
                        {fato.status === 'ok' ? (
                          <Badge
                            variant="outline"
                            className="text-meta shrink-0 gap-1 border-nexus-emerald/40 text-nexus-emerald"
                          >
                            <CheckCircle2 className="h-4 w-4" className="h-3 w-3" /> medido
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="text-meta shrink-0 gap-1 border-nexus-amber/40 text-nexus-amber"
                          >
                            <AlertTriangle className="h-4 w-4" className="h-3 w-3" /> indisponível
                          </Badge>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}

          {todos.length > 0 && (
            <p className="text-meta text-muted-foreground">
              {disponiveis} de {todos.length} fatos medidos nesta consulta.
            </p>
          )}
        </CardContent>
      </Card>

      {pendentes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-title-sm">Aguardando fonte: config_regras_negocio</CardTitle>
            <p className="text-meta text-muted-foreground">
              {pendentes.length} fatos dependem da tabela de regras de negócio e a leitura falhou
              nesta consulta. Ficam aqui para não se perderem, sem valor inventado.
            </p>
          </CardHeader>
          <CardContent>
            <details className="text-meta">
              <summary className="cursor-pointer text-muted-foreground">
                Ver os {pendentes.length} fatos pendentes de fonte
              </summary>
              <ul className="mt-2 space-y-1">
                {pendentes.map((p) => (
                  <li key={p.source} className="text-muted-foreground flex gap-2">
                    <code className="text-nexus-cyan/80 shrink-0">{p.source}</code>
                    <span>{p.template}</span>
                  </li>
                ))}
              </ul>
            </details>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
