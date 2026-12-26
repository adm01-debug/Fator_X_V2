import type { LucideIcon } from 'lucide-react';

import { EmptyState } from '@/components/shared/EmptyState';

interface SharedEmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  className?: string;
  variant?: 'default' | 'compact' | 'minimal';
}

/** @deprecated use `EmptyState` from `@/components/shared/EmptyState`. */
export function SharedEmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  className,
  variant = 'default',
}: SharedEmptyStateProps) {
  return (
    <EmptyState
      icon={Icon}
      title={title}
      description={description}
      actionLabel={actionLabel}
      onAction={onAction}
      secondaryLabel={secondaryActionLabel}
      onSecondary={onSecondaryAction}
      className={className}
      variant={variant}
    />
  );
}
