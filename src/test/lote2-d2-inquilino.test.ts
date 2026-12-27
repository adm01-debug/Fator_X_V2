/**
 * Toda gravação destes services precisa levar `workspace_id` e `user_id`: sem eles a RLS
 * recusa a linha. Registro filho nasce no workspace do pai, não no que está ativo na tela.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarBanco } from './lote2-d2-banco-falso';

const h = vi.hoisted(() => ({
  banco: null as unknown as ReturnType<typeof import('./lote2-d2-banco-falso').criarBanco>,
}));

vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/agentService', () => ({ getWorkspaceId: async () => 'ws-ativo' }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: 'u1', email: 'a@b.c' } }, error: null }) },
    from: (t: string) => h.banco.from(t),
  },
}));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (t: string) => h.banco.from(t),
    rpc: async () => ({ data: null, error: null }),
    functions: { invoke: async () => ({ data: null, error: null }) },
  },
}));
vi.mock('@/lib/mcp/mcpClient', () => ({
  NexusMCPClient: class {
    connect = async () => ({ tools: [{ name: 'buscar' }], resources: [] });
  },
}));

h.banco = criarBanco();
const { banco } = h;

import { createTestCase, createEvaluationDataset } from '@/services/evaluationsService';
import { replayExecution } from '@/services/executionHistoryService';
import { createPlaybook } from '@/services/incidentService';
import { createActionItem } from '@/services/postmortemService';
import { promptExperimentService } from '@/services/promptExperimentService';
import { replayForkService } from '@/services/replayForkService';
import {
  createArticle,
  createHelpCenter,
  createPost,
  createThread,
} from '@/services/knowledgeManagementService';
import {
  createCollection,
  createCollectionForKB,
  createCollectionInKB,
  createDocument,
} from '@/services/knowledgeService';
import { createNotebook } from '@/services/notebooksService';
import { createNote } from '@/services/notesService';
import { createTemplate } from '@/services/noteTemplatesService';
import { getAllMCPTools, registerMCPServer } from '@/lib/mcp/mcpRegistry';
import { exportUsageRecord } from '@/lib/tracing/tracingExporters';

const PAIS = ['collections', 'evaluation_datasets', 'forum_threads', 'help_centers', 'knowledge_bases'];

beforeEach(() => {
  banco.limpar();
  for (const t of PAIS) banco.responder(t, 'select', { data: [{ workspace_id: 'ws-pai' }] });
});

const ATIVO = { workspace_id: 'ws-ativo', user_id: 'u1' };
const DO_PAI = { workspace_id: 'ws-pai', user_id: 'u1' };

const casos: Array<[string, string, object, () => Promise<unknown>]> = [
  ['caso de teste', 'test_cases', DO_PAI, () => createTestCase({ dataset_id: 'd1', input: 'oi' })],
  ['dataset de avaliação', 'evaluation_datasets', { ...DO_PAI }, () =>
    createEvaluationDataset({ name: 'd', workspace_id: 'ws-pai' })],
  ['ação do postmortem', 'postmortem_action_items', DO_PAI, () =>
    createActionItem({
      postmortem_id: 'p1', workspace_id: 'ws-pai', description: 'x', owner_id: null,
      owner_name: null, due_date: null, priority: 'P1', status: 'open',
    })],
  ['playbook de incidente', 'incident_playbooks', DO_PAI, () =>
    createPlaybook({
      workspace_id: 'ws-pai', name: 'p', trigger_type: 'manual', trigger_config: {}, actions: [],
      enabled: true, cooldown_minutes: 5, created_by: 'u1',
    })],
  ['experimento de prompt', 'prompt_experiments', DO_PAI, () =>
    promptExperimentService.create({
      workspace_id: 'ws-pai', agent_id: 'a1', name: 'e', variant_a_version_id: 'v1',
      variant_b_version_id: 'v2',
    })],
  ['fork de replay', 'replay_forks', ATIVO, () =>
    replayForkService.create({
      name: 'f', parent_execution_id: 'e1', fork_step_index: 0, state_snapshot: [],
    })],
  ['help center', 'help_centers', DO_PAI, () =>
    createHelpCenter({ workspace_id: 'ws-pai', slug: 's', title: 't' })],
  ['artigo', 'kb_articles', DO_PAI, () =>
    createArticle({ knowledge_base_id: 'kb1', slug: 's', title: 't' })],
  ['tópico do fórum', 'forum_threads', DO_PAI, () =>
    createThread({ help_center_id: 'hc1', title: 't', body: 'b' })],
  ['resposta do fórum', 'forum_posts', DO_PAI, () => createPost({ thread_id: 't1', body: 'b' })],
  ['coleção sem base', 'collections', ATIVO, () => createCollection('c')],
  ['coleção na base', 'collections', DO_PAI, () => createCollectionInKB('kb1', 'c')],
  ['coleção na base (com descrição)', 'collections', DO_PAI, () => createCollectionForKB('kb1', 'c', 'd')],
  ['documento', 'documents', DO_PAI, () => createDocument({ title: 't', collection_id: 'c1' })],
  ['notebook', 'collections', DO_PAI, () =>
    createNotebook('ws-pai', { name: 'n', knowledge_base_id: 'kb1' })],
  ['nota', 'notebook_notes', DO_PAI, () =>
    createNote({ workspaceId: 'ws-pai', collectionId: 'c1', title: 't' })],
  ['modelo de nota', 'notebook_note_templates', DO_PAI, () =>
    createTemplate({
      workspace_id: 'ws-pai', collection_id: null, name: 'n', description: null,
      title_pattern: '', body_md: '', tags: [], scope: 'workspace',
    })],
  ['servidor MCP', 'mcp_servers', ATIVO, () => registerMCPServer({ name: 'm', url: 'https://m' })],
  ['consumo de LLM', 'usage_records', ATIVO, () =>
    exportUsageRecord({
      trace_id: 't', agent_id: 'a1', spans: [{ attributes: { 'cost.usd': 1 } }],
    } as never)],
];

describe('gravação leva workspace e usuário', () => {
  it.each(casos)('%s', async (_nome, tabela, carimbo, gravar) => {
    await gravar();
    expect(banco.gravado(tabela)).toMatchObject(carimbo);
  });

  it('réplica de execução nasce no workspace da original', async () => {
    banco.responder('execution_history', 'select', {
      data: [{
        id: 'e1', workspace_id: 'ws-pai', execution_type: 'agent', source_id: 's',
        source_name: 'n', input_data: {}, tags: [],
      }],
    });
    await replayExecution('e1');
    expect(banco.gravado('execution_history')).toMatchObject({ ...DO_PAI, created_by: 'u1' });
  });

  it('pai inacessível vira erro, não gravação em outro workspace', async () => {
    banco.responder('evaluation_datasets', 'select', { data: [] });
    await expect(createTestCase({ dataset_id: 'd1', input: 'oi' })).rejects.toThrow('origem');
    expect(banco.gravado('test_cases')).toBeUndefined();
  });

  it('as ferramentas descobertas no cadastro do MCP chegam a quem lista', async () => {
    banco.responder('mcp_servers', 'select', {
      data: [{ status: 'connected', name: 'm', tools: [], tools_discovered: [{ name: 'buscar' }] }],
    });
    await expect(getAllMCPTools()).resolves.toMatchObject([{ name: 'buscar', serverName: 'm' }]);
  });
});
