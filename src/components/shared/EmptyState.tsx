import { LucideIcon, Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type EmptyStateIllustration = 'default' | 'agents' | 'data' | 'search';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  /** Mantido por compatibilidade: a ilustração padrão do sistema é única. */
  illustration?: EmptyStateIllustration;
  className?: string;
  variant?: 'default' | 'compact' | 'minimal';
}

/**
 * Lista vazia de todo o sistema: ícone de 24 px em círculo de 48, título,
 * texto e uma ação principal do padrão.
 */
export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondary,
  className,
  variant = 'default',
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center',
        variant === 'default' && 'py-12 px-6',
        variant === 'compact' && 'py-8 px-4',
        variant === 'minimal' && 'py-4 px-2',
        className,
      )}
      role="status"
      aria-label={title}
    >
      <div
        className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground"
        aria-hidden="true"
      >
        <Icon className="h-6 w-6" />
      </div>

      <h3 className="text-title-sm font-semibold text-foreground">{title}</h3>
      {description && (
        <p className="mt-1 max-w-md text-body text-muted-foreground">{description}</p>
      )}

      {(actionLabel || secondaryLabel) && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {actionLabel && onAction && <Button onClick={onAction}>{actionLabel}</Button>}
          {secondaryLabel && onSecondary && (
            <Button onClick={onSecondary} variant="outline">
              {secondaryLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
