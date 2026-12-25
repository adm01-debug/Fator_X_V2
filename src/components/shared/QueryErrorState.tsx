import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * QueryErrorState — a terceira peça que faltava no design system interno.
 *
 * Etapa 223 do `docs/qa/04-PLANO.md` (achado UI-STATE-01).
 *
 * O repositório tinha componente para "carregando" (`PageSkeleton`,
 * `SkeletonLoader`, `LoadingSpinner`) e para "vazio" (`EmptyState`,
 * `SharedEmptyState`), e **nenhum** para "a consulta falhou". O número do achado
 * sai disso: 13 telas sem loading e 17 sem vazio, contra 59 sem erro. Sem a peça
 * comum, cada autor copiava o vizinho — e o vizinho também não tratava erro.
 *
 * `ErrorBoundary` não cobre este caso: ele captura exceção de **render**
 * (`getDerivedStateFromError`). Uma `useQuery` rejeitada não lança durante o
 * render; ela devolve `isError: true`, que ninguém lia.
 *
 * ## A ordem dos três estados
 *
 * A guarda do estado vazio é o detalhe que importa. Sem ela a tela mostra
 * "nenhum registro" **junto** com o erro:
 *
 * ```tsx
 * {q.isLoading && <Skeleton className="h-4 w-4" className="h-16 w-full" />}
 * {q.isError && <QueryErrorState className="h-4 w-4" error={q.error} onRetry={q.refetch} />}
 * {!q.isLoading && !q.isError && itens.length === 0 && <EmptyState className="h-4 w-4" title="…" />}
 * {itens.map(…)}
 * ```
 *
 * ## `role="alert"`, e não `role="status"`
 *
 * `EmptyState` usa `role="status"`, o papel ARIA de informação neutra. Falha de
 * consulta é alerta. Estender `EmptyState` com `variant="error"` faria vazio e
 * falha soarem iguais no leitor de tela e parecerem iguais na tela — que é
 * exatamente o defeito sendo corrigido.
 */
interface QueryErrorStateProps {
  /** O `error` do `useQuery`, cru. */
  error: unknown;
  /** Normalmente o `refetch` da própria consulta. */
  onRetry?: () => void;
  title?: string;
  /** `inline` = banner dentro de um card · `block` = ocupa a área do conteúdo. */
  variant?: 'inline' | 'block';
}

/**
 * Mensagem do erro, em uma linha e de propósito local: um módulo novo no caminho
 * de 56 telas é superfície a mais sem ganho.
 */
function mensagemDoErro(error: unknown): string {
  return error instanceof Error ? error.message : 'Erro desconhecido';
}

export function QueryErrorState({
  error,
  onRetry,
  title = 'Não foi possível carregar',
  variant = 'block',
}: QueryErrorStateProps) {
  const mensagem = mensagemDoErro(error);

  if (variant === 'inline') {
    return (
      <div
        role="alert"
        className="flex items-start gap-3 rounded-lg border border-nexus-rose/40 bg-nexus-rose/10 p-3"
      >
        <AlertTriangle className="h-4 w-4" className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
        <p className="text-body-sm text-foreground">
          {title}: {mensagem}
        </p>
        {onRetry && (
          <Button size="sm" variant="outline" className="ml-auto shrink-0" onClick={onRetry}>
            <RefreshCw className="h-4 w-4" className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            Tentar de novo
          </Button>
        )}
      </div>
    );
  }

  return (
    <div
      role="alert"
      className="flex items-center gap-3 rounded-xl border border-nexus-rose/40 bg-nexus-rose/10 p-4"
    >
      <AlertTriangle className="h-4 w-4" className="h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
      <div className="flex-1">
        <p className="text-body-sm font-medium text-foreground">{title}</p>
        <p className="text-meta text-muted-foreground">{mensagem}</p>
      </div>
      {onRetry && (
        <Button size="sm" variant="outline" className="shrink-0" onClick={onRetry}>
          <RefreshCw className="h-4 w-4" className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          Tentar de novo
        </Button>
      )}
    </div>
  );
}
