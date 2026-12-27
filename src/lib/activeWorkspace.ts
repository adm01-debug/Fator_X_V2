/**
 * SSOT: qual workspace está ativo. É a escolha feita no `WorkspaceSwitcher` ou, sem escolha, a
 * primeira resolução da sessão. Fica fora de `agentService` e de `useCurrentWorkspace` para os
 * dois lerem e gravarem a mesma escolha sem import circular.
 */
const ACTIVE_WORKSPACE_KEY = 'nexus.activeWorkspaceId';

/** Disparado em `window` quando o workspace ativo muda. */
export const EVENTO_WORKSPACE_ATIVO = 'nexus:workspace-ativo';

/** Só é usada quando o navegador não deixa gravar no storage (modo privado, cota cheia). */
let escolhaEmMemoria: string | null = null;

export function readStoredWorkspaceId(): string | null {
  if (escolhaEmMemoria) return escolhaEmMemoria;
  try {
    return window.localStorage.getItem(ACTIVE_WORKSPACE_KEY);
  } catch {
    return null;
  }
}

export function storeWorkspaceId(workspaceId: string) {
  if (typeof window === 'undefined' || readStoredWorkspaceId() === workspaceId) return;
  try {
    window.localStorage.setItem(ACTIVE_WORKSPACE_KEY, workspaceId);
    escolhaEmMemoria = null;
  } catch {
    // storage indisponivel (modo privado): o workspace segue valido na sessao
    escolhaEmMemoria = workspaceId;
  }
  window.dispatchEvent(new Event(EVENTO_WORKSPACE_ATIVO));
}

/** Saída do usuário: o próximo na mesma aba não pode herdar a escolha. */
export function clearStoredWorkspaceId() {
  escolhaEmMemoria = null;
  try {
    window.localStorage.removeItem(ACTIVE_WORKSPACE_KEY);
  } catch {
    // storage indisponível: não há o que apagar
  }
}

/** Para `useSyncExternalStore`: avisa troca nesta aba e nas outras. */
export function subscribeActiveWorkspace(onChange: () => void): () => void {
  window.addEventListener(EVENTO_WORKSPACE_ATIVO, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(EVENTO_WORKSPACE_ATIVO, onChange);
    window.removeEventListener('storage', onChange);
  };
}
