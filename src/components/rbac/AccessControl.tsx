/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — AccessControl Component
 * ═══════════════════════════════════════════════════════════════
 * Conditionally renders children based on user permissions.
 * Pattern: CopilotKit <CopilotGuard> + Dify workspace permissions
 *
 * Usage:
 *   <AccessControl permission="agents.create">
 *     <Button>Criar Agente</Button>
 *   </AccessControl>
 *
 *   <AccessControl permission={['agents.update', 'agents.delete']} mode="all" fallback={<Badge>Sem acesso</Badge>}>
 *     <DangerZone />
 *   </AccessControl>
 */

import { forwardRef, type ReactNode } from 'react';
import { toast } from 'sonner';

import { useRBAC } from '@/hooks/useRBAC';
import type { PermissionKey } from '@/services/rbacService';

interface AccessControlProps {
  /** Required permission(s) */
  permission: PermissionKey | PermissionKey[];
  /** 'any' = at least one permission, 'all' = all permissions required */
  mode?: 'any' | 'all';
  /** Content to render when authorized */
  children: ReactNode;
  /** Content to render when NOT authorized (optional) */
  fallback?: ReactNode;
  /** If true, show a loading skeleton while permissions load */
  showLoading?: boolean;
}

export const AccessControl = forwardRef<HTMLDivElement, AccessControlProps>(function AccessControl(
  { permission, mode = 'any', children, fallback = null, showLoading = false },
  ref,
) {
  const { can, loading, error, reload } = useRBAC();

  if (loading) {
    if (showLoading) {
      return <div ref={ref} className="animate-pulse bg-card rounded-lg h-8 w-24" />;
    }
    return null;
  }

  if (can(permission, mode)) {
    return <>{children}</>;
  }

  // Leitura que falhou não é falta de permissão: diz o que houve e deixa tentar de novo.
  if (error) {
    return (
      <div ref={ref} role="alert" className="inline text-meta text-muted-foreground">
        Não foi possível verificar suas permissões.{' '}
        <button type="button" className="underline text-primary" onClick={reload}>
          Tentar de novo
        </button>
      </div>
    );
  }

  return <>{fallback}</>;
});

/**
 * Hook version for programmatic checks in event handlers.
 *
 * Usage:
 *   const { guardAction } = useAccessGuard();
 *   const handleDelete = guardAction('agents.delete', async () => {
 *     await deleteAgent(id);
 *   });
 */

export function useAccessGuard() {
  const { can, error } = useRBAC();

  return {
    guardAction: (
      permission: PermissionKey | PermissionKey[],
      action: () => void | Promise<void>,
      onDenied?: () => void,
    ) => {
      return async () => {
        if (can(permission)) {
          await action();
        } else if (error) {
          toast.error('Não foi possível verificar suas permissões', {
            description: 'Recarregue a página e tente de novo.',
          });
        } else {
          toast.error('Acesso Negado', {
            description: 'Você não tem permissão para realizar esta ação.',
            icon: '🔒',
          });
          onDenied?.();
        }
      };
    },
    can,
  };
}
