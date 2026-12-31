import { Link, useLocation } from 'react-router-dom';
import { ChevronRight, LayoutDashboard } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTrilha } from './breadcrumbsRotulos';

/**
 * Trilha do cabeçalho da página (`PageHeader`), visível no computador. No
 * celular a mesma trilha já aparece no topo da área de conteúdo, vinda do
 * `AppLayout`, e aqui ela fica oculta para não repetir.
 */
export function BreadcrumbsDaPagina({
  className,
  forcarVisivel,
}: {
  className?: string;
  /** Mostra em qualquer largura (usado pelo AppLayout no celular). */
  forcarVisivel?: boolean;
}) {
  const caminho = useTrilha();
  const atual = useLocation().pathname.replace(/\/+$/, '');
  if (caminho.length === 0) return null;
  return (
    <nav
      className={cn(
        'flex flex-wrap items-center gap-1 text-caption text-muted-foreground',
        forcarVisivel ? 'flex' : 'hidden lg:flex',
        className,
      )}
      aria-label="Navegação hierárquica"
    >
      <Link
        to="/"
        className="flex items-center gap-1.5 rounded-md px-1 py-0.5 transition-colors hover:text-primary"
        aria-label="Ir para o Dashboard"
      >
        <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>

      {caminho.map((degrau, indice) => {
        // Numa tela sem nome próprio (um registro), o degrau acima continua sendo um link.
        const ultimo = indice === caminho.length - 1 && degrau.caminho === atual;
        return (
          <span key={degrau.caminho} className="flex items-center">
            <ChevronRight className="mx-0.5 h-3 w-3" aria-hidden="true" />
            {ultimo ? (
              <span aria-current="page" className="px-1 text-foreground">
                {degrau.rotulo}
              </span>
            ) : (
              <Link
                to={degrau.caminho}
                className="rounded-md px-1 py-0.5 transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {degrau.rotulo}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}

/** Mantido para imports antigos: a trilha agora é única por tela. */
export const Breadcrumbs = BreadcrumbsDaPagina;
