import { memo } from 'react';

interface StatusBadgeProps {
  status: string;
  size?: 'sm' | 'md';
}

const TONE_CLASS: Record<'success' | 'warning' | 'danger' | 'info' | 'muted' | 'primary', string> =
  {
    success: 'nexus-badge-success',
    warning: 'nexus-badge-warning',
    danger: 'nexus-badge-danger',
    info: 'nexus-badge-info',
    muted: 'nexus-badge-muted',
    primary: 'nexus-badge-primary',
  };

const statusConfig: Record<string, { tone: keyof typeof TONE_CLASS; label: string }> = {
  // ── Success / Production ──
  active: { tone: 'success', label: 'Ativo' },
  connected: { tone: 'success', label: 'Conectado' },
  synced: { tone: 'success', label: 'Sincronizado' },
  completed: { tone: 'success', label: 'Concluído' },
  success: { tone: 'success', label: 'Sucesso' },
  production: { tone: 'success', label: 'Produção' },
  monitoring: { tone: 'success', label: 'Monitorando' },

  // ── In-progress / Testing (cyan) ──
  testing: { tone: 'info', label: 'Testando' },
  tested: { tone: 'info', label: 'Testado' },
  configured: { tone: 'info', label: 'Configurado' },
  syncing: { tone: 'info', label: 'Sincronizando' },
  running: { tone: 'info', label: 'Executando' },
  deploying: { tone: 'info', label: 'Publicando' },
  info: { tone: 'info', label: 'Info' },
  debug: { tone: 'info', label: 'Debug' },

  // ── Warning / Staging (amber) ──
  review: { tone: 'warning', label: 'Revisão' },
  staging: { tone: 'warning', label: 'Homologação' },
  paused: { tone: 'warning', label: 'Pausado' },
  pending: { tone: 'warning', label: 'Pendente' },
  queued: { tone: 'warning', label: 'Na fila' },
  invited: { tone: 'warning', label: 'Convidado' },
  warning: { tone: 'warning', label: 'Aviso' },
  planned: { tone: 'warning', label: 'Planejado' },
  in_progress: { tone: 'info', label: 'Em andamento' },
  waiting: { tone: 'warning', label: 'Aguardando' },
  partial: { tone: 'warning', label: 'Parcial' },
  skipped: { tone: 'muted', label: 'Ignorado' },
  ok: { tone: 'success', label: 'Ok' },
  scoping: { tone: 'warning', label: 'Em análise' },

  // ── Danger / Error ──
  deprecated: { tone: 'danger', label: 'Descontinuado' },
  archived: { tone: 'danger', label: 'Arquivado' },
  error: { tone: 'danger', label: 'Erro' },
  critical: { tone: 'danger', label: 'Crítico' },
  failed: { tone: 'danger', label: 'Falhou' },
  timeout: { tone: 'danger', label: 'Tempo esgotado' },
  disconnected: { tone: 'danger', label: 'Desconectado' },
  disabled: { tone: 'danger', label: 'Desabilitado' },
  inactive: { tone: 'danger', label: 'Inativo' },

  // ── Neutral / Draft (muted) ──
  draft: { tone: 'muted', label: 'Rascunho' },
  published: { tone: 'success', label: 'Publicado' },
  succeeded: { tone: 'success', label: 'Concluído' },
  cancelled: { tone: 'muted', label: 'Cancelado' },
  prototype: { tone: 'primary', label: 'Protótipo' },
  development: { tone: 'primary', label: 'Desenvolvimento' },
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
