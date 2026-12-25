/**
 * DbPosturePanel — primeira tela das duas views de auditoria de banco que o
 * schema versiona desde `20260724000001`/`20260724000003` e que nenhuma página
 * lia (medido em 17/12/2026).
 *
 * O que o dono passa a ver sem abrir SQL:
 *   1. quais funções de `public` qualquer usuário logado pode executar e quais
 *      delas não fixam `search_path` (`needs_review`);
 *   2. quais das 15 tabelas de automação estão sem política RLS.
 *
 * Quando a view não existe no banco apontado, o painel diz isso com o nome do
 * objeto em vez de mostrar "nenhum achado" — a diferença entre auditoria limpa
 * e auditoria que não rodou é o erro mais caro deste repo.
 */
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Database, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  cobrirTabelasAutomacao,
  lerFuncoesExpostas,
  lerPoliticasAutomacao,
  type DisponibilidadeObjeto,
} from '@/services/dbPostureService';
import { useWorkspaceId } from '@/hooks/use-data';
import { mensagemErro } from '@/lib/postgrestAvailability';
import { cn } from '@/lib/utils';

function MensagemIndisponivel({
  objeto,
  disponibilidade,
}: {
  objeto: string;
  disponibilidade: Exclude<DisponibilidadeObjeto, 'ok'>;
}) {
  return (
    <p className="text-body-sm text-muted-foreground">
      {disponibilidade === 'ausente' ? (
        <>
          A função <code className="text-meta">{objeto}</code> não existe no banco em que o app está
          apontado. A migration que a cria está no repositório mas não foi aplicada — nada aqui foi
          auditado.
        </>
      ) : (
        <>
          Acesso negado em <code className="text-meta">{objeto}</code>: a leitura exige
          administrador do workspace. Nada aqui foi auditado.
        </>
      )}
    </p>
  );
}

function FuncoesExpostas({ workspaceId }: { workspaceId: string }) {
  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ['db-posture', 'security-definer', workspaceId],
    queryFn: () => lerFuncoesExpostas(workspaceId),
    retry: false,
  });

  const paraRevisar = (data?.linhas ?? []).filter((f) => f.needs_review);
  const total = data?.linhas.length ?? 0;

  return (
    <div className="nexus-card">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
          <ShieldCheck className="h-4 w-4" className="h-4 w-4 text-nexus-cyan" /> Funções expostas a anon/authenticated
          {total > 0 && (
            <Badge variant="outline" className="text-meta">
              {total}
            </Badge>
          )}
          {paraRevisar.length > 0 && (
            <Badge variant="destructive" className="text-meta">
              {paraRevisar.length} sem search_path
            </Badge>
          )}
        </h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
          aria-label="Recarregar funções expostas"
        >
          <RefreshCw className="h-4 w-4" className={cn('h-4 w-4', isFetching && 'animate-spin')} />
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-body-sm text-muted-foreground">
          <Loader2 className="h-4 w-4" className="h-4 w-4 animate-spin" /> Lendo o catálogo…
        </div>
      ) : error ? (
        <p className="text-body-sm text-muted-foreground">
          Falha ao ler a auditoria de funções: {mensagemErro(error)}
        </p>
      ) : data && data.disponibilidade !== 'ok' ? (
        <MensagemIndisponivel className="h-4 w-4" objeto={data.objeto} disponibilidade={data.disponibilidade} />
      ) : total === 0 ? (
        <p className="text-body-sm text-muted-foreground">
          Nenhuma função de <code className="text-meta">public</code> tem EXECUTE para
          anon/authenticated.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {[...(data?.linhas ?? [])]
            .sort((a, b) => Number(b.needs_review) - Number(a.needs_review))
            .map((f) => (
              <li
                key={`${f.schema}.${f.function_name}`}
                className="flex flex-wrap items-center justify-between gap-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-body-sm font-medium text-foreground truncate">
                    {f.schema}.{f.function_name}
                  </p>
                  <p className="text-meta text-muted-foreground">
                    {f.has_search_path
                      ? 'search_path fixo na definição'
                      : 'sem SET search_path — resolve schema pelo caminho do chamador'}
                    {f.comment ? ` · ${f.comment}` : ''}
                  </p>
                </div>
                {f.needs_review ? (
                  <Badge variant="destructive" className="text-meta shrink-0">
                    <AlertTriangle className="h-4 w-4" className="h-3 w-3 mr-1" /> revisar
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-meta shrink-0">
                    ok
                  </Badge>
                )}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}

function PoliticasAutomacao({ workspaceId }: { workspaceId: string }) {
  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ['db-posture', 'rls-automacao', workspaceId],
    queryFn: () => lerPoliticasAutomacao(workspaceId),
    retry: false,
  });

  const cobertura = cobrirTabelasAutomacao(data?.linhas ?? []);
  const descobertas = cobertura.filter((c) => c.semPolitica);

  return (
    <div className="nexus-card">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
          <Database className="h-4 w-4" className="h-4 w-4 text-nexus-purple" /> Políticas RLS das tabelas de automação
          {data?.disponibilidade === 'ok' && (
            <Badge variant="outline" className="text-meta">
              {data.linhas.length} política{data.linhas.length === 1 ? '' : 's'}
            </Badge>
          )}
          {data?.disponibilidade === 'ok' && descobertas.length > 0 && (
            <Badge variant="destructive" className="text-meta">
              {descobertas.length} tabela{descobertas.length === 1 ? '' : 's'} sem política
            </Badge>
          )}
        </h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
          aria-label="Recarregar políticas RLS"
        >
          <RefreshCw className="h-4 w-4" className={cn('h-4 w-4', isFetching && 'animate-spin')} />
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-body-sm text-muted-foreground">
          <Loader2 className="h-4 w-4" className="h-4 w-4 animate-spin" /> Lendo as políticas…
        </div>
      ) : error ? (
        <p className="text-body-sm text-muted-foreground">
          Falha ao ler as políticas: {mensagemErro(error)}
        </p>
      ) : data && data.disponibilidade !== 'ok' ? (
        <MensagemIndisponivel className="h-4 w-4" objeto={data.objeto} disponibilidade={data.disponibilidade} />
      ) : (
        <ul className="divide-y divide-border">
          {cobertura.map((c) => (
            <li key={c.tabela} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-body-sm font-medium text-foreground truncate">{c.tabela}</p>
                <p className="text-meta text-muted-foreground">
                  {c.semPolitica
                    ? 'nenhuma política — com RLS ligado nega tudo, desligado libera tudo'
                    : `${c.politicas.length} política${c.politicas.length === 1 ? '' : 's'} · ${c.comandos.join(', ')}`}
                </p>
              </div>
              {c.semPolitica ? (
                <Badge variant="destructive" className="text-meta shrink-0">
                  <AlertTriangle className="h-4 w-4" className="h-3 w-3 mr-1" /> sem política
                </Badge>
              ) : (
                <Badge variant="outline" className="text-meta shrink-0">
                  coberta
                </Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function DbPosturePanel() {
  const { data: workspaceId, isLoading } = useWorkspaceId();

  if (isLoading) {
    return (
      <div className="nexus-card flex items-center gap-2 text-body-sm text-muted-foreground">
        <Loader2 className="h-4 w-4" className="h-4 w-4 animate-spin" /> Resolvendo o workspace…
      </div>
    );
  }

  if (!workspaceId) {
    return (
      <div className="nexus-card">
        <p className="text-body-sm text-muted-foreground">
          Sem workspace resolvido: a auditoria de banco exige administrador de um workspace.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <FuncoesExpostas className="h-4 w-4" workspaceId={workspaceId} />
      <PoliticasAutomacao className="h-4 w-4" workspaceId={workspaceId} />
    </div>
  );
}
