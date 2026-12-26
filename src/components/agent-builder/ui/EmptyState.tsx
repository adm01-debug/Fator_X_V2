import { Inbox } from 'lucide-react';

import { EmptyState as SharedEmptyState } from '@/components/shared/EmptyState';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  /** Aceito por compatibilidade; a ilustração é sempre a do sistema. */
  icon?: string;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  className,
}: EmptyStateProps) {
  return (
    <SharedEmptyState
      icon={Inbox}
      title={title}
      description={description}
      actionLabel={actionLabel}
      onAction={onAction}
      className={cn('py-12', className)}
    />
  );
}
