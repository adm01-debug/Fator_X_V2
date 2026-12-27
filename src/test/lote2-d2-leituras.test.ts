/** Falha de leitura sobe como erro, e o que a tela chama de total é o total. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarBanco, type Chamada } from './lote2-d2-banco-falso';

const h = vi.hoisted(() => ({
  banco: null as unknown as ReturnType<typeof import('./lote2-d2-banco-falso').criarBanco>,
  rpc: vi.fn(),
}));

vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getUser: async () => ({ data: { user: { id: 'u1', email: 'ana@b.c' } }, error: null }),
      getSession: async () => ({ data: { session: null } }),
    },
    rpc: h.rpc,
  },
}));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (t: string) => h.banco.from(t),
    rpc: h.rpc,
    functions: { invoke: async () => ({ data: null, error: { message: 'sem provedor' } }) },
  },
}));

h.banco = criarBanco();
const { banco } = h;
const NEGADO = { data: null, error: { message: 'negado' } };

import { detectKnowledgeDecay } from '@/services/knowledgeDecayService';
import { getSummary } from '@/services/irPlaybookService';
import { fetchSLOSummary } from '@/lib/slo/sloService';
import { fetchOracleHistory } from '@/lib/oracleHistory';
import { getOracleStats } from '@/services/oracleService';
import { replayForkService } from '@/services/replayForkService';
import { hydrateSkillsFromDB } from '@/services/progressiveSkillLoader';
import {
  getEmbeddingHealth,
  listDeadLetterChunks,
  listTranslations,
} from '@/services/knowledgeManagementService';
import { searchNotebookChunks } from '@/services/notebookSearchService';
import { getIngestionThroughput } from '@/services/knowledgeService';
import { listSkills, somarInstalacoes } from '@/services/marketplaceService';
import { openOrCreateDailyNote } from '@/services/noteTemplatesService';
import { clearWorkspaceCache, getWorkspaceInfo, setActiveWorkspace } from '@/lib/agentService';

/** Recorta as linhas como o PostgREST: respeita `range`/`limit` e o teto de 1000. */
function paginar(linhas: unknown[]) {
  return (c: Chamada) => {
    const range = c.filtros.find((f) => f[0] === 'range') as [string, number, number] | undefined;
    const limit = c.filtros.find((f) => f[0] === 'limit') as [string, number] | undefined;
    const de = range?.[1] ?? 0;
    const ate = Math.min(range ? range[2] + 1 : (limit?.[1] ?? Infinity), de + 1000);
    return { data: linhas.slice(de, ate), count: linhas.length };
  };
}

beforeEach(() => {
  banco.limpar();
  h.rpc.mockReset();
});

describe('falha de leitura não vira "não há dados"', () => {
  it.each<[string, string, () => Promise<unknown>]>([
    ['decaimento de conhecimento', 'agent_memories', () => detectKnowledgeDecay()],
    ['histórico do Oráculo', 'oracle_history', () => fetchOracleHistory()],
    ['forks de replay', 'replay_forks', () => replayForkService.list()],
    ['skills do banco', 'agent_skills', () => hydrateSkillsFromDB()],
    ['preço das skills', 'skill_marketplace_meta', () => listSkills()],
  ])('%s', async (_nome, tabela, ler) => {
    banco.responder('skill_registry', 'select', { data: [{ id: 's1', name: 'a', slug: 'a' }] });
    banco.responder(tabela, 'select', NEGADO);
    await expect(ler()).rejects.toMatchObject({ message: 'negado' });
  });

  it('SLO: resposta sem métricas é indisponibilidade, não resumo', async () => {
    // O que `get_slo_summary` devolve hoje em produção.
    h.rpc.mockResolvedValue({ data: { window_hours: 24, note: 'SLO tracking stub' }, error: null });
    await expect(fetchSLOSummary()).rejects.toThrow('indisponível');

    const resumo = {
      total_traces: 0, success_rate: 100, p95_latency_ms: 0, p99_latency_ms: 0,
      top_agents: [], timeseries: [],
    };
    h.rpc.mockResolvedValue({ data: resumo, error: null });
    await expect(fetchSLOSummary()).resolves.toEqual(resumo);
  });
});

describe('contrato com o banco', () => {
  it('resumo de incidentes desembrulha a linha e casa o nome do MTTR', async () => {
    h.rpc.mockResolvedValue({
      data: [{ active_playbooks: 7, reviews_overdue: 2, mttr_avg_minutes: 12.4, open_gaps: 3 }],
      error: null,
    });
    await expect(getSummary('ws')).resolves.toEqual({
      active_playbooks: 7, reviews_overdue: 2, avg_mttr_minutes: 12.4, open_gaps: 3,
    });
  });

  it('traduções ordenam por coluna que existe', async () => {
    await listTranslations('a1');
    expect(banco.chamadas[0].filtros).toContainEqual(['order', 'target_language']);
  });

  it('busca sem notebook manda null (a RPC recusa string vazia em uuid)', async () => {
    h.rpc.mockResolvedValue({ data: [], error: null });
    await searchNotebookChunks('termo', null);
    expect(h.rpc).toHaveBeenCalledWith(
      'hybrid_search_notebook',
      expect.objectContaining({ p_notebook_id: null }),
    );
  });

  it('saúde de embeddings conta os trechos do workspace, com ou sem base', async () => {
    banco.responder('chunks', 'select', { data: [{ id: 'c1' }], count: 3 });
    await expect(getEmbeddingHealth('ws-1')).resolves.toEqual({
      pending: 3, failed_retryable: 3, dead_letter: 3,
    });
    await expect(listDeadLetterChunks('ws-1')).resolves.toHaveLength(1);
    expect(banco.chamadas).toHaveLength(4);
    for (const c of banco.chamadas) {
      expect(c.tabela).toBe('chunks');
      expect(c.filtros).toContainEqual(['eq', 'workspace_id', 'ws-1']);
    }
  });
});

describe('totais e datas', () => {
  it('decaimento diz quantas memórias existem e mede pela última edição', async () => {
    const dias = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    banco.responder('agent_memories', 'select', {
      data: [{ id: 'm1', content: 'x', created_at: dias(400), updated_at: dias(1), relevance_score: 1 }],
      count: 950,
    });
    const r = await detectKnowledgeDecay(1);
    expect(r).toMatchObject({ total_scanned: 1, total_available: 950, fresh_count: 1 });
    expect(r.items[0].age_days).toBeCloseTo(1, 0);
  });

  it('estatística do Oráculo passa do teto de 1000 linhas', async () => {
    banco.responder(
      'oracle_history',
      'select',
      paginar(Array.from({ length: 1500 }, () => ({ total_cost_usd: 1, total_tokens: 2 }))),
    );
    await expect(getOracleStats()).resolves.toMatchObject({ totalQueries: 1500, totalCost: 1500 });
  });

  it('filtro de data do Oráculo usa o dia de quem filtra', async () => {
    await fetchOracleHistory({ dateFrom: '2026-12-26', dateTo: '2026-12-26' });
    expect(banco.chamadas[0].filtros).toContainEqual([
      'gte', 'created_at', new Date(2026, 11, 26, 0, 0, 0).toISOString(),
    ]);
    expect(banco.chamadas[0].filtros).toContainEqual([
      'lte', 'created_at', new Date(2026, 11, 26, 23, 59, 59, 999).toISOString(),
    ]);
  });

  it('ingestões: tudo que aconteceu hoje, de 00:00 a 23:59 locais, cai na barra de hoje', async () => {
    const as = (hora: number, min: number) => {
      const d = new Date();
      d.setHours(hora, min, 0, 0);
      return { created_at: d.toISOString(), status: 'ready' };
    };
    banco.responder('document_ingestions', 'select', { data: [as(0, 1), as(12, 0), as(23, 59)] });
    const pontos = await getIngestionThroughput(3);
    expect(pontos.map((p) => p.total)).toEqual([0, 0, 3]);
  });

  it('marketplace filtra preço e nota no catálogo inteiro e soma todas as instalações', async () => {
    const skills = Array.from({ length: 72 }, (_, i) => ({
      id: `s${i}`, name: `s${i}`, slug: `s${i}`, install_count: 1,
    }));
    banco.responder('skill_registry', 'select', paginar(skills));
    // A única paga está fora das 60 mais instaladas.
    banco.responder('skill_marketplace_meta', 'select', (c) => {
      const ids = c.filtros.find((f) => f[0] === 'in')?.[2] as string[];
      return {
        data: ids.includes('s71') ? [{ skill_id: 's71', price_cents: 990, avg_rating: 5 }] : [],
      };
    });
    expect((await listSkills({ pricing: 'paid' })).map((s) => s.id)).toEqual(['s71']);
    expect((await listSkills({ sort: 'top_rated' }))[0].id).toBe('s71');
    expect(await listSkills()).toHaveLength(60);
    await expect(somarInstalacoes()).resolves.toBe(72);
  });
});

describe('Daily Note', () => {
  it('nasce marcada numa gravação só e reaproveita a do dia', async () => {
    h.rpc.mockResolvedValue({ data: null, error: null });
    await openOrCreateDailyNote({ workspaceId: 'ws', collectionId: 'c1' });
    const notas = banco.chamadas.filter((c) => c.tabela === 'notebook_notes');
    expect(notas.map((c) => c.op)).toEqual(['select', 'insert', 'update']);
    expect(notas[1].payload).toMatchObject({ is_daily: true });
    expect(notas[2].payload).toMatchObject({ tags: ['daily'] });

    banco.limpar();
    // Duas do mesmo dia (não há índice único): abre a primeira, sem erro.
    banco.responder('notebook_notes', 'select', { data: [{ id: 'n1' }, { id: 'n2' }] });
    await expect(
      openOrCreateDailyNote({ workspaceId: 'ws', collectionId: 'c1' }),
    ).resolves.toMatchObject({ id: 'n1' });
    expect(banco.chamadas[0].filtros).toContainEqual(['limit', 1]);
  });
});

describe('getWorkspaceInfo', () => {
  beforeEach(() => {
    clearWorkspaceCache();
    window.localStorage.clear();
  });

  it('segue o workspace ativo e não inventa plano quando a linha não é legível', async () => {
    setActiveWorkspace('ws-b');
    banco.responder('workspace_members', 'select', { data: [{ role: 'member' }] });
    banco.responder('agents', 'select', { count: 3 });

    await expect(getWorkspaceInfo()).resolves.toMatchObject({
      name: null, plan: null, maxAgents: null, agentCount: 3, role: 'member',
    });
    const agentes = banco.chamadas.find((c) => c.tabela === 'agents');
    expect(agentes?.filtros).toContainEqual(['eq', 'workspace_id', 'ws-b']);
  });

  it('erro na contagem sobe em vez de virar zero', async () => {
    setActiveWorkspace('ws-b');
    banco.responder('agents', 'select', NEGADO);
    await expect(getWorkspaceInfo()).rejects.toMatchObject({ message: 'negado' });
  });
});
