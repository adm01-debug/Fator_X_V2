/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — ProtectedRoute Component
 * ═══════════════════════════════════════════════════════════════
 * Route-level guard that redirects unauthorized users.
 * Pattern: n8n enterprise route protection
 *
 * Usage in App.tsx:
 *   <Route path="/settings" element={
 *     <ProtectedRoute permission="settings.read">
 *       <SettingsPage />
 *     </ProtectedRoute>
 *   } />
 */

import { type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useRBAC } from '@/hooks/useRBAC';
import { useAuth } from '@/contexts/AuthContext';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import type { PermissionKey, RoleKey } from '@/services/rbacService';

interface ProtectedRouteProps {
  children: ReactNode;
  /** Required permission(s) — checked via RBAC */
  permission?: PermissionKey | PermissionKey[];
  /** Required minimum role level */
  minRole?: RoleKey;
  /** Redirect path when unauthorized (default: /agents) */
  redirectTo?: string;
  /** 'any' or 'all' for multiple permissions */
  mode?: 'any' | 'all';
}

export function ProtectedRoute({
  children,
  permission,
  minRole,
  redirectTo = '/agents',
  mode = 'any',
}: ProtectedRouteProps) {
  const { user, loading: authLoading } = useAuth();
  const { can, isAtLeast, loading: rbacLoading, error: erroPermissoes, reload } = useRBAC();

  // Still loading auth or RBAC
  if (authLoading || rbacLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-muted-foreground text-body-sm">Verificando permissões...</p>
        </div>
      </div>
    );
  }

  // Not authenticated
  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  // A leitura das permissões falhou: não dá para dizer que a pessoa não tem acesso.
  const negado = (permission && !can(permission, mode)) || (minRole && !isAtLeast(minRole));
  if (negado && erroPermissoes) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="max-w-md p-8">
          <QueryErrorState
            error={new Error(erroPermissoes)}
            title="Não foi possível verificar suas permissões"
            onRetry={reload}
          />
        </div>
      </div>
    );
  }

  // Check permission
  if (permission && !can(permission, mode)) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="text-center max-w-md p-8">
          <div className="text-5xl mb-4">🔒</div>
          <h2 className="text-xl font-bold text-foreground mb-2">Acesso Restrito</h2>
          <p className="text-muted-foreground mb-6">
            Você não tem permissão para acessar esta página.
            Entre em contato com o administrador do workspace.
          </p>
          <a
            href={redirectTo}
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-foreground rounded-lg hover:bg-primary/80 transition-colors"
          >
            Voltar para Agentes
          </a>
        </div>
      </div>
    );
  }

  // Check role level
  if (minRole && !isAtLeast(minRole)) {
    return <Navigate to={redirectTo} replace />;
  }

  return <>{children}</>;
}
