/**
 * Workflow, etapas, execução, checkpoint e bifurcação nascem com o inquilino que a RLS exige.
 * Webhook de teste chega à edge pelo parâmetro que ela lê e devolve o status real.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

const { getWorkspaceId } = vi.hoisted(() => ({ getWorkspaceId: vi.fn() }));

vi.mock('@/integrations/supabase/client', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabase: m.getSharedSupabaseMock('d3-wf', { id: 'u1' }).client };
});
vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('d3-wf', { id: 'u1' }).client };
});
vi.mock('@/lib/agentService', () => ({ getWorkspaceId: () => getWorkspaceId() }));
vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { saveWorkflow } from '@/services/workflowsService';
import { forkFromCheckpoint, saveCheckpoint, startExecution } from '@/services/workflowCheckpointService';
import { triggerWebhookViaEF } from '@/services/webhookTriggerService';

const db = getSharedSupabaseMock('d3-wf', { id: 'u1' });
const no = { id: 'n1', type: 'executor', position: { x: 0, y: 0 }, data: {} };

beforeEach(() => {
  db.reset();
  getWorkspaceId.mockReset().mockResolvedValue('ws-ativo');
});

describe('saveWorkflow', () => {
  it('workflow novo e suas etapas levam workspace e autor', async () => {
    db.setTableResult('workflows', { data: { id: 'wf1', name: 'x' } });

    await saveWorkflow({ name: 'x', nodes: [no] });

    expect(db.calls.upsert.mock.calls[0][0]).toMatchObject({ workspace_id: 'ws-ativo', user_id: 'u1' });
    expect(db.calls.insert.mock.calls[0][0]).toEqual([
      expect.objectContaining({ workspace_id: 'ws-ativo', user_id: 'u1', workflow_id: 'wf1' }),
    ]);
  });

  it('salvar um existente mantém o inquilino e não troca o autor', async () => {
    db.setTableResult('workflows', { data: { id: 'wf1', name: 'x', workspace_id: 'ws-do-workflow' } });

    await saveWorkflow({ id: 'wf1', name: 'x', nodes: [no] });

    const linha = db.calls.upsert.mock.calls[0][0];
    expect(linha).toMatchObject({ id: 'wf1', workspace_id: 'ws-do-workflow' });
    expect(linha).not.toHaveProperty('user_id');
    expect(db.calls.insert.mock.calls[0][0][0]).toMatchObject({ workspace_id: 'ws-do-workflow' });
    expect(getWorkspaceId).not.toHaveBeenCalled();
  });

  it('sem workspace, falha antes de gravar', async () => {
    getWorkspaceId.mockRejectedValue(new Error('Workspace not found'));
    await expect(saveWorkflow({ name: 'x', nodes: [] })).rejects.toThrow('Workspace not found');
    expect(db.calls.upsert).not.toHaveBeenCalled();
  });
});

describe('execução e checkpoint', () => {
  it('a execução nasce no workspace do workflow', async () => {
    db.setTableResult('workflows', { data: { workspace_id: 'ws-do-workflow' } });
    await startExecution('wf1', { a: 1 });
    expect(db.calls.insert.mock.calls[0][0]).toMatchObject({
      workspace_id: 'ws-do-workflow', user_id: 'u1', workflow_id: 'wf1', status: 'running',
    });
  });

  it('o checkpoint nasce no workspace da execução', async () => {
    db.setTableResult('workflow_executions', { data: { id: 'e1', workspace_id: 'ws-da-execucao' } });
    await saveCheckpoint({ execution_id: 'e1', node_id: 'n', node_type: 't', step_index: 0, state: {} });
    expect(db.calls.insert.mock.calls[0][0]).toMatchObject({
      workspace_id: 'ws-da-execucao', user_id: 'u1', execution_id: 'e1',
    });
  });

  it('a bifurcação carimba a execução nova e cada checkpoint copiado', async () => {
    const checkpoint = {
      id: 'c1', execution_id: 'e1', node_id: 'n', node_type: 't', step_index: 0, state: {},
      cost_usd: 0, tokens_used: 0, duration_ms: 0, status: 'completed',
    };
    db.setTableResult('workflow_executions', {
      data: { id: 'e1', workflow_id: 'wf1', workspace_id: 'ws-da-origem', input: {} },
    });
    // `getCheckpoint` lê um, `getCheckpoints` lê a lista: a linha serve aos dois formatos.
    db.setTableResult('workflow_checkpoints', { data: Object.assign([checkpoint], checkpoint) });

    await forkFromCheckpoint({ checkpoint_id: 'c1' });

    const linhas = db.calls.insert.mock.calls.map(([linha]) => linha);
    expect(linhas).toHaveLength(2);
    for (const linha of linhas) {
      expect(linha).toMatchObject({ workspace_id: 'ws-da-origem', user_id: 'u1' });
    }
  });
});

describe('triggerWebhookViaEF', () => {
  it('manda o path na URL, que é onde a edge lê, e devolve o status recebido', async () => {
    db.setInvokeImpl(() => ({
      data: { success: true }, error: null, response: new Response(null, { status: 202 }),
    }));

    const resultado = await triggerWebhookViaEF({ path: '/webhooks/ab cd' });

    const [funcao, opcoes] = db.calls.invoke.mock.calls[0];
    expect(new URL(`https://x/${funcao}`).searchParams.get('path')).toBe('/webhooks/ab cd');
    expect(opcoes.body).toHaveProperty('event_type');
    expect(resultado.status).toBe(202);
  });

  it('recusa da edge chega à tela com o status e o motivo', async () => {
    db.setInvokeImpl(() => ({
      data: null,
      error: { message: 'Edge Function returned a non-2xx status code' },
      response: new Response('{}', { status: 401 }),
    }));
    await expect(triggerWebhookViaEF({ path: '/webhooks/a' })).rejects.toThrow('Status 401');
  });
});
