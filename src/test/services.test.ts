import { describe, it, expect, vi, beforeEach } from 'vitest';

type Resposta = { data?: unknown; count?: number | null; error?: Error | null };

/**
 * Banco de mentira que ANOTA o que o serviço pediu: tabela, operação e filtros. Antes o mock era
 * montado e nunca interrogado — 20 dos 23 casos só afirmavam `typeof === 'function'`.
 */
const h = vi.hoisted(() => ({
  chamadas: [] as { tabela: string; passos: [string, ...unknown[]][] }[],
  respostas: {} as Record<string, Resposta[]>,
  rpc: vi.fn(),
  usuario: { id: 'user-123' } as { id: string } | null,
}));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (tabela: string) => {
      const chamada = { tabela, passos: [] as [string, ...unknown[]][] };
      h.chamadas.push(chamada);
      const cadeia: Record<string, unknown> = new Proxy(
        {},
        {
          get: (_alvo, metodo: string) => {
            if (metodo === 'then') {
              // Uma resposta por consulta à tabela; a última se repete.
              const fila = h.respostas[tabela] ?? [{}];
              const { data = [], count = null, error = null } = fila.length > 1 ? fila.shift()! : fila[0];
              return (ok: (v: unknown) => unknown) =>
                Promise.resolve({ data: error ? null : data, count, error }).then(ok);
            }
            return (...args: unknown[]) => {
              chamada.passos.push([metodo, ...args]);
              return cadeia;
            };
          },
        },
      );
      return cadeia;
    },
    rpc: h.rpc,
  },
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: async () => ({ data: { user: h.usuario } }) } },
}));
vi.mock('@/hooks/useCurrentWorkspace', () => ({ resolveWorkspaceId: async () => 'ws-1' }));
vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

/** Os passos da única consulta feita à tabela. */
function consulta(tabela: string) {
  const feitas = h.chamadas.filter((c) => c.tabela === tabela);
  expect(feitas, `consultas a ${tabela}`).toHaveLength(1);
  return feitas[0].passos;
}
const falhar = (tabela: string) => {
  h.respostas[tabela] = [{ error: new Error('negado pela RLS') }];
};

/** Listagem paginada: contagem real, página pedida ao banco e falha que não vira lista vazia. */
async function confereListagem(
  tabela: string,
  listar: (limit: number, offset: number) => Promise<{ data: unknown[]; total: number }>,
) {
  h.respostas[tabela] = [{ data: [{ id: 'x' }], count: 42 }];
  expect(await listar(10, 20)).toEqual({ data: [{ id: 'x' }], total: 42 });
  const passos = consulta(tabela);
  expect(passos).toContainEqual(['select', expect.any(String), { count: 'exact' }]);
  expect(passos).toContainEqual(['range', 20, 29]);

  falhar(tabela);
  await expect(listar(10, 0)).rejects.toThrow('negado pela RLS');
}

describe('Service Layer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.chamadas.length = 0;
    h.respostas = {};
    h.usuario = { id: 'user-123' };
    h.rpc.mockReset();
    h.rpc.mockResolvedValue({ data: true, error: null });
  });

  describe('knowledgeService', () => {
    it('listKnowledgeBases pagina no banco e propaga a falha', async () => {
      const { listKnowledgeBases } = await import('@/services/knowledgeService');
      await confereListagem('knowledge_bases', listKnowledgeBases);
    });

    it('deleteKnowledgeBase apaga só a base pedida e propaga a falha', async () => {
      const { deleteKnowledgeBase } = await import('@/services/knowledgeService');
      await deleteKnowledgeBase('kb-1');
      expect(consulta('knowledge_bases').slice(0, 2)).toEqual([['delete'], ['eq', 'id', 'kb-1']]);
      falhar('knowledge_bases');
      await expect(deleteKnowledgeBase('kb-1')).rejects.toThrow('negado pela RLS');
    });

    it('listVectorIndexes pagina no banco e propaga a falha', async () => {
      const { listVectorIndexes } = await import('@/services/knowledgeService');
      await confereListagem('vector_indexes', listVectorIndexes);
    });

    it('getChunkEmbeddingStats conta cada estado no banco, sem baixar os trechos', async () => {
      const { getChunkEmbeddingStats } = await import('@/services/knowledgeService');
      h.respostas.chunks = [{ count: 7 }, { count: 2 }, { count: 1 }];
      expect(await getChunkEmbeddingStats()).toEqual({ done: 7, pending: 2, failed: 1 });
      const estados = h.chamadas.map((c) => c.passos.find(([m]) => m === 'eq'));
      expect(estados).toEqual([
        ['eq', 'embedding_status', 'done'],
        ['eq', 'embedding_status', 'pending'],
        ['eq', 'embedding_status', 'failed'],
      ]);
      for (const c of h.chamadas) {
        expect(c.passos).toContainEqual(['select', expect.any(String), { count: 'exact', head: true }]);
      }
    });
  });

  describe('evaluationsService', () => {
    it('listEvaluationRuns pagina no banco e propaga a falha', async () => {
      const { listEvaluationRuns } = await import('@/services/evaluationsService');
      await confereListagem('evaluation_runs', (limit, offset) => listEvaluationRuns({ limit, offset }));
    });

    it('listEvaluationDatasets pagina no banco e propaga a falha', async () => {
      const { listEvaluationDatasets } = await import('@/services/evaluationsService');
      await confereListagem('evaluation_datasets', (limit, offset) =>
        listEvaluationDatasets({ limit, offset }),
      );
    });

    it('listTestCases traz só os casos do dataset pedido', async () => {
      const { listTestCases } = await import('@/services/evaluationsService');
      await confereListagem('test_cases', (limit, offset) => listTestCases('ds-1', { limit, offset }));
      expect(h.chamadas[0].passos).toContainEqual(['eq', 'dataset_id', 'ds-1']);
    });
  });

  describe('deploymentsService', () => {
    const AGENTE = {
      id: 'a1',
      name: 'Atendente',
      avatar_emoji: '🤖',
      status: 'production',
      version: 3,
      config: {
        deploy_channels: [
          { channel: 'whatsapp', name: 'WhatsApp', enabled: true },
          { channel: 'slack', name: 'Slack', enabled: false },
          { channel: 'web', name: '', enabled: true },
        ],
      },
    };

    it('listDeployedAgents cruza os canais ligados do agente com a conexão de cada um', async () => {
      const { listDeployedAgents } = await import('@/services/deploymentsService');
      h.respostas.agents = [{ data: [AGENTE] }];
      h.respostas.deploy_connections = [
        { data: [{ agent_id: 'a1', channel: 'whatsapp', status: 'active', message_count: 12 }] },
      ];
      const [agente] = await listDeployedAgents();
      expect(agente).toMatchObject({ id: 'a1', status: 'production', version: 'v3' });
      expect(agente.channels).toEqual([
        expect.objectContaining({ name: 'WhatsApp', status: 'active', messages: 12 }),
        expect.objectContaining({ name: 'web', status: 'inactive', messages: 0 }),
      ]);
      expect(consulta('agents')).toContainEqual(['in', 'status', ['production', 'staging', 'monitoring']]);
      expect(consulta('deploy_connections')).toContainEqual(['in', 'agent_id', ['a1']]);

      // Sem conseguir ler as conexões, todo canal apareceria "inativo".
      falhar('deploy_connections');
      await expect(listDeployedAgents()).rejects.toThrow('negado pela RLS');
    });

    it('exports getApiEndpoint', async () => {
      const { getApiEndpoint } = await import('@/services/deploymentsService');
      const endpoint = getApiEndpoint('test-agent');
      expect(endpoint).toContain('/functions/v1/widget-proxy/chat');
    });
  });

  describe('securityService', () => {
    it('listApiKeys nunca pede o hash da chave ao banco', async () => {
      const { listApiKeys } = await import('@/services/securityService');
      h.respostas.api_keys = [{ data: [{ id: 'k1' }] }];
      expect(await listApiKeys()).toEqual([{ id: 'k1' }]);
      const [, colunas] = consulta('api_keys').find(([m]) => m === 'select')!;
      expect(colunas).toContain('key_prefix');
      expect(colunas).not.toMatch(/key_hash|\*/);
      falhar('api_keys');
      await expect(listApiKeys()).rejects.toThrow('negado pela RLS');
    });

    it('createApiKey grava só o hash, no workspace do usuário, e devolve a chave uma vez', async () => {
      const { createApiKey } = await import('@/services/securityService');
      const criada = JSON.stringify(await createApiKey('CI', ['read']));
      const chave = criada.match(/nxs_[0-9a-f]{32}/)?.[0] as string;
      expect(chave).toBeTruthy();

      const [, linha] = consulta('api_keys').find(([m]) => m === 'insert') as [string, Record<string, unknown>];
      expect(linha).toMatchObject({ user_id: 'user-123', workspace_id: 'ws-1', name: 'CI', scopes: ['read'] });
      expect(linha.key_prefix).toBe(chave.slice(0, 12));
      expect(JSON.stringify(linha), 'a chave em claro foi gravada').not.toContain(chave);
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(chave));
      const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
      expect(linha.key_hash).toBe(hex);
    });

    it('createApiKey recusa quem não está logado e quem não administra o workspace', async () => {
      const { createApiKey } = await import('@/services/securityService');
      h.usuario = null;
      await expect(createApiKey('CI')).rejects.toThrow('Not authenticated');

      h.usuario = { id: 'user-123' };
      h.rpc.mockResolvedValue({ data: false, error: null });
      await expect(createApiKey('CI')).rejects.toThrow('Sem permissão para gerar chave de API');
      expect(h.chamadas.some((c) => c.passos.some(([m]) => m === 'insert'))).toBe(false);
    });

    it('revokeApiKey desativa a chave pedida (não apaga) e deixa rastro', async () => {
      const { revokeApiKey } = await import('@/services/securityService');
      h.respostas.api_keys = [{ data: [{ id: 'k1' }] }];
      await revokeApiKey('k1');
      expect(consulta('api_keys').slice(0, 2)).toEqual([
        ['update', { is_active: false }],
        ['eq', 'id', 'k1'],
      ]);
      expect(h.rpc).toHaveBeenCalledWith(
        'registrar_evento_seguranca',
        expect.objectContaining({ p_event_type: 'api_key_revoked', p_details: { api_key_id: 'k1' } }),
      );
      h.rpc.mockClear();
      falhar('api_keys');
      await expect(revokeApiKey('k1')).rejects.toThrow('negado pela RLS');
      expect(h.rpc, 'revogação que falhou não pode constar como feita').not.toHaveBeenCalled();
    });

    it('getAuditLog lê a trilha particionada, com teto e filtro de autor', async () => {
      const { getAuditLog } = await import('@/services/securityService');
      await getAuditLog({ userId: 'u9', limit: 5 });
      const passos = consulta('audit_log_v2');
      expect(passos).toContainEqual(['limit', 5]);
      expect(passos).toContainEqual(['eq', 'user_id', 'u9']);
      falhar('audit_log_v2');
      await expect(getAuditLog()).rejects.toThrow('negado pela RLS');
    });

    it('logSecurityEvent chama a RPC de auditoria com o autor implicito', async () => {
      const { rpc } = h;
      rpc.mockResolvedValueOnce({ data: 'evt-1', error: null });

      const { logSecurityEvent } = await import('@/services/securityService');
      await logSecurityEvent('api_key_revoked', {
        severity: 'medium',
        workspaceId: null,
        details: { api_key_id: 'k1' },
      });

      expect(rpc).toHaveBeenCalledWith('registrar_evento_seguranca', {
        p_event_type: 'api_key_revoked',
        p_severity: 'medium',
        p_workspace: undefined,
        p_details: { api_key_id: 'k1' },
      });
    });

    it('logSecurityEvent nunca lanca: falha de auditoria nao derruba a operacao', async () => {
      const { rpc } = h;
      rpc.mockResolvedValueOnce({ data: null, error: new Error('42501') });

      const { logSecurityEvent } = await import('@/services/securityService');
      await expect(logSecurityEvent('x')).resolves.toBeUndefined();
    });

    it('logSecurityEvent usa info como severidade padrao', async () => {
      const { rpc } = h;
      rpc.mockResolvedValueOnce({ data: 'evt-2', error: null });

      const { logSecurityEvent } = await import('@/services/securityService');
      await logSecurityEvent('login_ok');

      expect(rpc).toHaveBeenCalledWith('registrar_evento_seguranca', {
        p_event_type: 'login_ok',
        p_severity: 'info',
        p_workspace: undefined,
        p_details: {},
      });
    });
  });

  describe('billingService', () => {
    it('getAgentUsage pede só a janela de dias e pagina no banco', async () => {
      const { getAgentUsage } = await import('@/services/billingService');
      await confereListagem('agent_usage', (limit, offset) => getAgentUsage(7, limit, offset));
      const [, coluna, desde] = h.chamadas[0].passos.find(([m]) => m === 'gte') as [string, string, string];
      expect(coluna).toBe('date');
      const dias = (Date.now() - new Date(desde).getTime()) / 86_400_000;
      expect(dias).toBeGreaterThanOrEqual(6.9);
      expect(dias).toBeLessThan(8.1);
    });

    it('listBudgets pagina no banco e propaga a falha', async () => {
      const { listBudgets } = await import('@/services/billingService');
      await confereListagem('budgets', listBudgets);
    });

    it('getModelPricing traz só preço vigente', async () => {
      const { getModelPricing } = await import('@/services/billingService');
      await confereListagem('model_pricing', getModelPricing);
      expect(h.chamadas[0].passos).toContainEqual(['is', 'effective_to', null]);
    });
  });

  describe('monitoringService', () => {
    it('getAgentTraces filtra pelo agente, com teto; "all" não vira filtro', async () => {
      const { getAgentTraces } = await import('@/services/monitoringService');
      h.respostas.agent_traces = [{ data: [{ id: 't1' }] }];
      await getAgentTraces({ agentId: 'a1', limit: 5 });
      const passos = consulta('agent_traces');
      expect(passos).toContainEqual(['eq', 'agent_id', 'a1']);
      expect(passos).toContainEqual(['limit', 5]);

      await getAgentTraces({ agentId: 'all' });
      expect(h.chamadas[1].passos.some(([m]) => m === 'eq')).toBe(false);

      falhar('agent_traces');
      await expect(getAgentTraces({})).rejects.toThrow('negado pela RLS');
    });

    it('getSessions traz só as sessões do próprio usuário; sem login, nem consulta', async () => {
      const { getSessions } = await import('@/services/monitoringService');
      h.usuario = null;
      expect(await getSessions({})).toEqual([]);
      expect(h.chamadas).toEqual([]);

      h.usuario = { id: 'user-123' };
      h.respostas.sessions = [{ data: [{ id: 's1' }] }];
      await getSessions({ agentId: 'a1' });
      expect(consulta('sessions')).toContainEqual(['eq', 'user_id', 'user-123']);
      expect(consulta('sessions')).toContainEqual(['eq', 'agent_id', 'a1']);
    });

    it('getDashboardMetrics conta no banco e não troca falha por zero', async () => {
      const { getDashboardMetrics } = await import('@/services/monitoringService');
      h.respostas.trace_events = [{ count: 9 }];
      h.respostas.alerts = [{ count: 2 }];
      expect(await getDashboardMetrics()).toMatchObject({ executions24h: 9, activeAlerts: 2 });
      expect(consulta('alerts')).toContainEqual(['eq', 'is_resolved', false]);
      const [, coluna, desde] = consulta('trace_events').find(([m]) => m === 'gte') as [string, string, string];
      expect(coluna).toBe('created_at');
      expect((Date.now() - new Date(desde).getTime()) / 3_600_000).toBeCloseTo(24, 1);

      falhar('alerts');
      await expect(getDashboardMetrics()).rejects.toThrow('negado pela RLS');
    });
  });
});
