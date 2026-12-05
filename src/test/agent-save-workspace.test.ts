/**
 * Etapa 083 do `docs/qa/04-PLANO.md` (DATA-02).
 *
 * `saveAgent` era o único de ~20 chamadores de `getWorkspaceId()` que transformava
 * a falha de inquilino em valor nulo: gravava `workspace_id: null`, mostrava o toast
 * de sucesso e o agente nascia órfão de workspace. Este teste fixa as duas metades do
 * contrato: sem workspace **não grava nada**, e com workspace a linha leva o id certo.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

let memberRows: Array<{ workspace_id: string; workspaces: { id: string; name: string } | null }> =
  [];
const insertSpy = vi.fn();
const updateSpy = vi.fn();

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } } }) },
  },
}));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: () => ({
      select: () => ({
        eq: () => Promise.resolve({ data: memberRows, error: null }),
      }),
      upsert: () => Promise.resolve({ error: null }),
      insert: (row: unknown) => {
        insertSpy(row);
        return {
          select: () => ({
            single: () =>
              Promise.resolve({
                data: { id: 'novo-agente', created_at: '2026-12-03T00:00:00Z', updated_at: null },
                error: null,
              }),
          }),
        };
      },
      update: (row: unknown) => {
        updateSpy(row);
        return { eq: () => Promise.resolve({ error: null }) };
      },
    }),
  },
}));

const agenteNovo = {
  name: 'Agente de teste',
  mission: 'testar',
  persona: 'assistant' as const,
  model: 'claude-sonnet-4.6',
  avatar_emoji: '🤖',
  reasoning: 'react' as const,
  status: 'draft' as const,
  version: 1,
  tags: [],
};

describe('saveAgent exige workspace (etapa 083)', () => {
  beforeEach(async () => {
    memberRows = [];
    insertSpy.mockClear();
    updateSpy.mockClear();
    window.localStorage.clear();
    const mod = await import('@/lib/agentService');
    mod.clearWorkspaceCache();
  });

  it('sem workspace, rejeita e não chama o insert', async () => {
    const { saveAgent } = await import('@/lib/agentService');
    await expect(saveAgent(agenteNovo as never)).rejects.toThrow('Workspace not found');
    expect(insertSpy).not.toHaveBeenCalled();
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('com workspace, o insert leva o workspace_id do inquilino', async () => {
    memberRows = [{ workspace_id: 'ws-alfa', workspaces: { id: 'ws-alfa', name: 'Alfa' } }];
    const { saveAgent } = await import('@/lib/agentService');
    const salvo = await saveAgent(agenteNovo as never);
    expect(salvo.id).toBe('novo-agente');
    expect(insertSpy).toHaveBeenCalledTimes(1);
    const linha = insertSpy.mock.calls[0][0] as Record<string, unknown>;
    expect(linha.workspace_id).toBe('ws-alfa');
    expect(linha.workspace_id).not.toBeNull();
  });
});
