/**
 * Escolha de workspace feita no `WorkspaceSwitcher`. Fica fora de `agentService` e de
 * `useCurrentWorkspace` para os dois lerem a mesma escolha sem import circular.
 */
const ACTIVE_WORKSPACE_KEY = 'nexus.activeWorkspaceId';
const CHANGE_EVENT = 'nexus:active-workspace-changed';

export function readStoredWorkspaceId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_WORKSPACE_KEY);
  } catch {
    return null;
  }
}

export function storeWorkspaceId(workspaceId: string) {
  if (readStoredWorkspaceId() !== workspaceId) {
    try {
      window.localStorage.setItem(ACTIVE_WORKSPACE_KEY, workspaceId);
    } catch {
      // storage indisponivel (modo privado): o workspace segue valido na sessao
      return;
    }
  }
  // Avisa os assinantes mesmo sem mudanca: `workspace-escolha-ativa` espera um
  // aviso por chamada e o `useSyncExternalStore` revalida o snapshot.
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Para `useSyncExternalStore`: avisa troca nesta aba e nas outras. */
export function subscribeActiveWorkspace(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}
