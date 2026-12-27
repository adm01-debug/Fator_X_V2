/** Ativar uma versão precisa chegar em `agents.config.system_prompt`, que é o que o runtime lê. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const updates: Array<{ tabela: string; valores: Record<string, unknown> }> = [];

vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: {} } }));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (tabela: string) => {
      let escrevendo = false;
      const resposta = () => {
        if (tabela === 'agents') {
          return escrevendo
            ? [{ id: 'a1' }]
            : { config: { temperatura: 1, system_prompt: 'velho' } };
        }
        return { content: 'texto da v2', agent_id: 'a1', is_active: true };
      };
      const q = {
        select: () => q,
        eq: () => q,
        update: (valores: Record<string, unknown>) => {
          escrevendo = true;
          updates.push({ tabela, valores });
          return q;
        },
        single: () => Promise.resolve({ data: resposta(), error: null }),
        maybeSingle: () => Promise.resolve({ data: resposta(), error: null }),
        then: (ok: (v: unknown) => unknown) =>
          Promise.resolve({ data: resposta(), error: null }).then(ok),
      };
      return q;
    },
  },
}));

const { restorePromptVersion, updatePromptVersion } =
  await import('@/services/promptVersionService');

const noAgente = () => updates.filter((u) => u.tabela === 'agents').map((u) => u.valores.config);

describe('publicação do prompt no agente', () => {
  beforeEach(() => {
    updates.length = 0;
  });

  it('restaurar publica o texto da versão sem apagar o resto da config', async () => {
    await restorePromptVersion('a1', 'v2');
    expect(noAgente()).toEqual([{ temperatura: 1, system_prompt: 'texto da v2' }]);
  });

  it('editar a versão ativa publica o texto novo', async () => {
    await updatePromptVersion('v2', 'editado');
    expect(noAgente()).toEqual([{ temperatura: 1, system_prompt: 'editado' }]);
  });
});
