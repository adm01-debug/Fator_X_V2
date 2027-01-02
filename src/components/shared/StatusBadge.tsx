import { memo } from 'react';
import { statusConfig, TONE_CLASS } from './statusCatalogo';

interface StatusBadgeProps {
  status: string;
  size?: 'sm' | 'md';
}

const ACTIVE_STATUSES = new Set([
  'active',
  'connected',
  'production',
  'monitoring',
  'running',
  'syncing',
]);

export const StatusBadge = memo(function StatusBadge({ status, size = 'sm' }: StatusBadgeProps) {
  const config = statusConfig[status] || { tone: 'info', label: status };
  const isActive = ACTIVE_STATUSES.has(status);
  return (
    <span
      className={`${TONE_CLASS[config.tone]} ${size === 'md' ? 'px-2.5 py-1 text-meta' : ''}`}
      role="status"
    >
      <span
        className={`inline-block h-1.5 w-1.5 rounded-full bg-current ${isActive ? 'animate-glow-pulse' : 'opacity-80'}`}
        aria-hidden="true"
      />
      {config.label}
    </span>
  );
});
