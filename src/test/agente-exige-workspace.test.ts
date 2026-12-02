/**
 * Etapa 083 do `docs/qa/04-PLANO.md` (achado DATA-02) — agente não pode nascer sem
 * workspace.
 *
 * Há **quatro** caminhos de criação de agente e todos podiam gravar
 * `workspace_id` nulo:
 *
 * 1. `src/lib/agentService.ts` — um `try/catch` engolia a falha de `getWorkspaceId()`
 *    e seguia gravando `null`, com toast de sucesso na tela;
 * 2. `src/stores/agentBuilderStore.ts` — o botão "Salvar" do builder não passa por
 *    `saveAgent`, e `agentToDbRow` fazia `workspace_id: workspace_id || undefined`;
 * 3. `src/components/agents/wizard/QuickCreateWizard.tsx` — o `insert` nem mencionava
 *    `workspace_id`;
 * 4. `src/lib/agentExportImport.ts` — `importAgentFromJSON` resolvia o inquilino por
 *    conta própria e inseria `member?.workspace_id` sem guard nenhum.
 *
 * O que quebra na prática não é o agente "desaparecer" (o criador ainda o vê, pela
 * policy `user_id = auth.uid()`), é o **isolamento por workspace**: colega de equipe e
 * admin não enxergam, o agente não entra em contagem nem cobrança por workspace, e as
 * policies de `agent_traces` resolvem `is_workspace_admin(auth.uid(), a.workspace_id)`
 * como nulo — nem o admin vê o histórico.
 *
 * Este teste cobre o caminho 1 (o do service). O caminho 2 (agentBuilderStore) tem
 * teste próprio em `src/test/agente-builder-nao-move-workspace.test.ts`, que cobre
 * tambem o UPDATE nao reescrever o inquilino. Os caminhos 3 (QuickCreateWizard) e
 * 4 (importAgentFromJSON) têm o mesmo guard, verificado por leitura do código, não
 * por teste automatizado — os dois dependem da mesma função (`getWorkspaceId`)
 * falhando alto.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabase: m.getSharedSupabaseMock('agente-ws-local').client };
});
vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('agente-ws-external').client };
});

import { saveAgent } from '@/lib/agentService';
import type { AgentConfig } from '@/types/agentTypes';

const external = getSharedSupabaseMock('agente-ws-external');
const local = getSharedSupabaseMock('agente-ws-local');
const localAuth = () => local.client.auth as { getUser: ReturnType<typeof vi.fn> };

const agente = {
  name: 'Agente de teste',
  mission: 'missão',
  persona: 'analyst',
  model: 'google/gemini-2.5-flash',
  avatar_emoji: '🤖',
  reasoning: 'cot',
  status: 'draft',
  version: 1,
  tags: [],
} as unknown as AgentConfig;

beforeEach(() => {
  external.reset();
  local.reset();
  localAuth().getUser = vi
    .fn()
    .mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
});

describe('saveAgent — workspace obrigatório', () => {
  it('não grava nada quando o usuário não tem workspace', async () => {
    // `getWorkspaceId()` lança quando `workspace_members` não devolve linha.
    // `listUserWorkspaces()` espera um array; vazio significa "sem workspace".
    external.setTableResult('workspace_members', { data: [], error: null });

    await expect(saveAgent(agente)).rejects.toThrow();
    expect(external.calls.insert).not.toHaveBeenCalled();
    expect(external.calls.update).not.toHaveBeenCalled();
  });

  it('grava o workspace resolvido, nunca nulo', async () => {
    external.setTableResult('workspace_members', {
      data: [{ workspace_id: 'ws-1', workspaces: { name: 'Workspace 1' } }],
      error: null,
    });
    external.setTableResult('agents', {
      data: { id: 'ag-1', created_at: 'agora', updated_at: 'agora' },
      error: null,
    });

    await saveAgent(agente);

    expect(external.calls.insert).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: 'user-1', workspace_id: 'ws-1' }),
    );
    const [row] = external.calls.insert.mock.calls[0] as [Record<string, unknown>];
    expect(row.workspace_id).not.toBeNull();
    expect(row.workspace_id).not.toBeUndefined();
  });
});
