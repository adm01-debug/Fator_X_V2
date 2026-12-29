/**
 * Etapa 247 do `docs/qa/04-PLANO.md` (HK-CACHE-01).
 *
 * O `agentBuilderStore` grava em `agents` e `agent_versions` e não avisa o cache
 * do React Query. Salvar e voltar para a lista mostrava o nome antigo por até
 * 5 minutos (`staleTime` de `App.tsx`) — e nem isso, pois
 * `refetchOnWindowFocus: false`. O histórico de versões também não tinha a
 * versão recém-criada.
 *
 * O que se tranca aqui: toda gravação bem-sucedida incrementa `savedSignal`
 * (o sinal que o layout observa para invalidar), e gravação que falhou **não**
 * incrementa — caso contrário, o cache seria descartado à toa a cada erro.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock('@/lib/agentService', () => ({ getWorkspaceId: vi.fn().mockResolvedValue('ws-1') }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/audit', () => ({
  audit: { agentUpdated: vi.fn(), agentCreated: vi.fn(), agentDeleted: vi.fn() },
}));

const estado = { erro: null as null | { message: string } };

vi.mock('@/integrations/supabase/externalClient', () => {
  const novoBuilder = (): Record<string, unknown> => {
    const b: Record<string, unknown> = {};
    b.update = () => novoBuilder();
    b.is = () => b;
    b.insert = () => Object.assign(Promise.resolve({ error: null, data: null }), b);
    b.select = () =>
      Object.assign(Promise.resolve({ data: [{ id: 'ag-1' }], error: estado.erro }), b);
    b.order = () => b;
    b.limit = () => b;
    b.upsert = () => Promise.resolve({ error: estado.erro });
    b.eq = () => {
      // `tool_policies` faz `.select('id').eq(...).eq(...)` e espera `data`;
      // sem `data`, o `for` de tools trava no primeiro item.
      const p = Promise.resolve({ data: [], error: estado.erro });
      return Object.assign(p, {
        maybeSingle: () =>
          Promise.resolve({ data: { id: 'ag-1', version: 3 }, error: estado.erro }),
        order: () => b,
        limit: () => Promise.resolve({ data: [], error: estado.erro }),
      });
    };
    b.single = () => Promise.resolve({ data: { id: 'ag-1', version: 3 }, error: estado.erro });
    return b;
  };
  const builder = novoBuilder();
  builder.update = () => builder;
  builder.maybeSingle = () =>
    Promise.resolve({ data: { id: 'ag-1', version: 3, workspace_id: 'ws-1' }, error: estado.erro });
  builder.eq = () =>
    Object.assign(Promise.resolve({ data: [{ id: 'ag-1' }], error: estado.erro }), builder);
  return { supabaseExternal: { from: () => builder } };
});

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } } }) },
    from: () => ({ insert: () => Promise.resolve({ error: null }) }),
  },
}));

import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import { DEFAULT_AGENT } from '@/data/agentBuilderData';

beforeEach(() => {
  vi.clearAllMocks();
  // O agente local esta na versao 1 e o banco na 3: o save abre o dialogo de
  // conflito (`window.confirm`). Aqui ele e "sobrescrever mesmo assim".
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  estado.erro = null;
  useAgentBuilderStore.setState({
    // Sem tools: o loop de `tool_policies` e outro assunto (etapa 142); aqui
    // interessa so o sinal de cache apos a gravacao em `agents`.
    agent: { ...DEFAULT_AGENT, id: 'ag-1', name: 'Agente A', version: 1, tools: [] },
    savedAgents: [{ id: 'ag-1', name: 'Agente A' } as never],
    savedSignal: 0,
    isDirty: true,
  } as never);
});

describe('agent-builder — cache é avisado a cada gravação', () => {
  it('saveAgent bem-sucedido incrementa savedSignal', async () => {
    // Sem `confirm` falso: o agente e o banco estao na versao 1, o save nao abre
    // dialogo e segue direto para o compare-and-set.
    useAgentBuilderStore.setState({ agent: { ...DEFAULT_AGENT, id: 'ag-1', name: 'Agente A' } } as never);
    const antes = useAgentBuilderStore.getState().savedSignal;
    await useAgentBuilderStore.getState().saveAgent();
    expect(useAgentBuilderStore.getState().savedSignal).toBe(antes + 1);
  });

  it('deleteAgent incrementa savedSignal (lista não mantém o excluído)', async () => {
    const antes = useAgentBuilderStore.getState().savedSignal;
    await useAgentBuilderStore.getState().deleteAgent('ag-1');
    expect(useAgentBuilderStore.getState().savedSignal).toBe(antes + 1);
  });

  it('gravação que falhou NÃO incrementa — não descarta cache à toa', async () => {
    estado.erro = { message: 'policy recusou' };
    const antes = useAgentBuilderStore.getState().savedSignal;
    await expect(useAgentBuilderStore.getState().deleteAgent('ag-1')).rejects.toBeTruthy();
    expect(useAgentBuilderStore.getState().savedSignal).toBe(antes);
  });
});
