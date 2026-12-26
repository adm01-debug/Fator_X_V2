import { memo } from 'react';

interface StatusBadgeProps {
  status: string;
  size?: 'sm' | 'md';
}

const statusConfig: Record<string, { className: string; label: string }> = {
  // ── Success / Production ──
  active: { className: 'nexus-badge-success', label: 'Ativo' },
  connected: { className: 'nexus-badge-success', label: 'Conectado' },
  synced: { className: 'nexus-badge-success', label: 'Sincronizado' },
  completed: { className: 'nexus-badge-success', label: 'Concluído' },
  success: { className: 'nexus-badge-success', label: 'Sucesso' },
  production: { className: 'nexus-badge-success', label: 'Produção' },
  monitoring: { className: 'nexus-badge-success', label: 'Monitorando' },

  // ── In-progress / Testing (cyan) ──
  testing: { className: 'nexus-badge-info', label: 'Testando' },
  tested: { className: 'nexus-badge-info', label: 'Testado' },
  configured: { className: 'nexus-badge-info', label: 'Configurado' },
  syncing: { className: 'nexus-badge-info', label: 'Sincronizando' },
  running: { className: 'nexus-badge-info', label: 'Executando' },
  deploying: { className: 'nexus-badge-info', label: 'Publicando' },
  info: { className: 'nexus-badge-info', label: 'Info' },
  debug: { className: 'nexus-badge-info', label: 'Debug' },

  // ── Warning / Staging (amber) ──
  review: { className: 'nexus-badge-warning', label: 'Revisão' },
  staging: { className: 'nexus-badge-warning', label: 'Homologação' },
  paused: { className: 'nexus-badge-warning', label: 'Pausado' },
  pending: { className: 'nexus-badge-warning', label: 'Pendente' },
  queued: { className: 'nexus-badge-warning', label: 'Na fila' },
  invited: { className: 'nexus-badge-warning', label: 'Convidado' },
  warning: { className: 'nexus-badge-warning', label: 'Aviso' },
  planned: { className: 'nexus-badge-warning', label: 'Planejado' },
  in_progress: { className: 'nexus-badge-info', label: 'Em andamento' },
  scoping: { className: 'nexus-badge-warning', label: 'Em análise' },

  // ── Danger / Error ──
  deprecated: { className: 'nexus-badge-danger', label: 'Descontinuado' },
  archived: { className: 'nexus-badge-danger', label: 'Arquivado' },
  error: { className: 'nexus-badge-danger', label: 'Erro' },
  critical: { className: 'nexus-badge-danger', label: 'Crítico' },
  failed: { className: 'nexus-badge-danger', label: 'Falhou' },
  timeout: { className: 'nexus-badge-danger', label: 'Tempo esgotado' },
  disconnected: { className: 'nexus-badge-danger', label: 'Desconectado' },
  disabled: { className: 'nexus-badge-danger', label: 'Desabilitado' },
  inactive: { className: 'nexus-badge-danger', label: 'Inativo' },

  // ── Neutral / Draft (muted) ──
  draft: { className: 'nexus-badge-muted', label: 'Rascunho' },
  published: { className: 'nexus-badge-success', label: 'Publicado' },
  succeeded: { className: 'nexus-badge-success', label: 'Concluído' },
  cancelled: { className: 'nexus-badge-muted', label: 'Cancelado' },
  prototype: { className: 'nexus-badge-primary', label: 'Protótipo' },
  development: { className: 'nexus-badge-primary', label: 'Desenvolvimento' },
};

const TONE_CLASS: Record<'success' | 'warning' | 'danger' | 'info' | 'muted' | 'primary', string> = {
  success: 'nexus-badge-success',
  warning: 'nexus-badge-warning',
  danger: 'nexus-badge-danger',
  info: 'nexus-badge-info',
  muted: 'nexus-badge-muted',
  primary: 'nexus-badge-primary',
};

export const statusLabel = (status: string): string => statusConfig[status]?.label ?? status;

/** Rótulo e tom de um estado conhecido; `null` quando o estado não está no dicionário. */
export function statusTone(status: string): { label: string; tone: string } | null {
  const config = statusConfig[status];
  return config ? { label: config.label, tone: TONE_CLASS[config.tone] } : null;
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
  const config = statusConfig[status] || { className: 'nexus-badge-info', label: status };
  const isActive = ACTIVE_STATUSES.has(status);
  return (
    <span
      className={`${config.className} ${size === 'md' ? 'px-2.5 py-1 text-meta' : ''}`}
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
