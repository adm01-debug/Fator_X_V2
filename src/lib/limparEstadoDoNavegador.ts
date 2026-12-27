/**
 * Apaga do navegador o conteúdo do usuário que está saindo, para o próximo na mesma
 * máquina não herdar rascunhos, históricos nem seleções. Preferências de interface
 * (tema, idioma, barra lateral, filtros) ficam.
 */
import { useAgentDrilldownStore } from '@/stores/agentDrilldownStore';
import { useCerebroStore } from '@/stores/cerebroStore';
import { useDatahubStore } from '@/stores/datahubStore';
import { clearStoredWorkspaceId } from '@/lib/activeWorkspace';

export const CHAVES_DO_USUARIO = [
  'quick-agent-wizard-drafts',
  'quick-agent-wizard-draft',
  'quick-agent-wizard-prompt-history.v1',
  'nexus.agent.draft-versions.v1',
  'nexus-datahub-query-history',
  'nexus-cerebro-search-history',
  'nexus-cerebro-store',
  'nexus-cmd-recent',
  'nexus.activeWorkspaceId',
];

const PREFIXOS_DO_USUARIO = ['nexus.savedTestRuns.v1.'];

export function limparEstadoDoNavegador() {
  // Os stores antes do storage: os persistidos regravam a chave ao serem zerados.
  useCerebroStore.getState().reset();
  useDatahubStore.getState().reset();
  useAgentDrilldownStore.getState().clearDrilldown();
  clearStoredWorkspaceId();
  try {
    for (const chave of Object.keys(window.localStorage)) {
      if (CHAVES_DO_USUARIO.includes(chave) || PREFIXOS_DO_USUARIO.some((p) => chave.startsWith(p)))
        window.localStorage.removeItem(chave);
    }
    // Tudo o que está em sessionStorage é da sessão que acabou (inclui senha E2EE).
    window.sessionStorage.clear();
  } catch {
    // storage indisponível (modo privado): não há o que apagar
  }
}
