/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — useRBAC Hook
 * ═══════════════════════════════════════════════════════════════
 * React hook for role-based access control.
 * Loads user's permissions once and caches them.
 *
 * Usage:
 *   const { can, role, loading } = useRBAC();
 *   if (can('agents.create')) { ... }
 *   if (can(['agents.update', 'agents.delete'], 'all')) { ... }
 */

import { useState, useEffect, useCallback, useMemo, useSyncExternalStore } from 'react';
import { readStoredWorkspaceId, subscribeActiveWorkspace } from '@/lib/activeWorkspace';
import { resolveWorkspaceId } from '@/hooks/useCurrentWorkspace';
import { useAuth } from '@/contexts/AuthContext';
import {
  getUserRole,
  getUserPermissions,
  hasPermission,
  type PermissionKey,
  type RoleKey,
} from '@/services/rbacService';

interface RBACState {
  role: RoleKey | null;
  permissions: Set<PermissionKey>;
  loading: boolean;
  error: string | null;
}

export function useRBAC() {
  const { user } = useAuth();
  const [state, setState] = useState<RBACState>({
    role: null,
    permissions: new Set(),
    loading: true,
    error: null,
  });
  // Trocar de workspace no seletor recarrega as permissoes.
  const userId = user?.id;
  const escolhido = useSyncExternalStore(subscribeActiveWorkspace, readStoredWorkspaceId);
  const [tentativa, setTentativa] = useState(0);
  const reload = useCallback(() => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    setTentativa((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!userId) {
      setState({ role: null, permissions: new Set(), loading: false, error: null });
      return;
    }

    let cancelled = false;

    async function loadPermissions() {
      try {
        // Etapa 100 do `docs/qa/04-PLANO.md` (RBAC-04): a escolha do workspace
        // saiu daqui. Era `.limit(1)` sem `order()`, e este workspace decide o
        // conjunto de permissoes que libera 44 rotas — a mesma pessoa podia ver
        // telas diferentes a cada F5. Agora vem do resolvedor canonico, que ordena.
        const workspaceId = await resolveWorkspaceId(userId!);

        if (!workspaceId) {
          if (!cancelled) {
            setState({ role: null, permissions: new Set(), loading: false, error: null });
          }
          return;
        }

        const [userRole, permissions] = await Promise.all([
          getUserRole(userId!, workspaceId),
          getUserPermissions(userId!, workspaceId),
        ]);

        if (!cancelled) {
          setState({
            role: (userRole?.role_key as RoleKey) ?? null,
            permissions,
            loading: false,
            error: null,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setState((prev) => ({
            ...prev,
            loading: false,
            error: err instanceof Error ? err.message : 'Failed to load permissions',
          }));
        }
      }
    }

    loadPermissions();
    return () => {
      cancelled = true;
    };
  }, [userId, escolhido, tentativa]);

  /**
   * Check if user has permission(s).
   * @param required - Single permission key or array of keys
   * @param mode - 'any' (default) = at least one, 'all' = every one
   */
  const can = useCallback(
    (required: PermissionKey | PermissionKey[], mode: 'any' | 'all' = 'any'): boolean => {
      // Admins can do everything
      if (state.role === 'workspace_admin') return true;
      return hasPermission(state.permissions, required, mode);
    },
    [state.role, state.permissions],
  );

  /**
   * Check if user has a specific role or higher.
   */
  const isAtLeast = useCallback(
    (requiredRole: RoleKey): boolean => {
      const levels: Record<string, number> = {
        workspace_admin: 100,
        agent_editor: 70,
        editor: 50,
        operator: 50,
        auditor: 40,
        agent_viewer: 30,
        viewer: 10,
      };
      if (!state.role) return false;
      return (levels[state.role] ?? 0) >= (levels[requiredRole] ?? 0);
    },
    [state.role],
  );

  const isAdmin = useMemo(() => state.role === 'workspace_admin', [state.role]);

  return {
    /** Check permission(s) */
    can,
    /** Check role hierarchy */
    isAtLeast,
    /** Current role key */
    role: state.role,
    /** Is workspace admin */
    isAdmin,
    /** All permissions as Set */
    permissions: state.permissions,
    /** Loading state */
    loading: state.loading && !!user?.id,
    /** Error message */
    error: state.error,
    /** Refaz a leitura das permissões (depois de uma falha) */
    reload,
  };
}
