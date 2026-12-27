/**
 * Etapas 209–210 do `docs/qa/04-PLANO.md` (SRV-ERR-01).
 *
 * Convenção fixada na etapa 208: leitura consumida por `useQuery` e escrita
 * lançam em caso de erro — devolver `[]`, `0` ou `undefined` transforma falha
 * de banco em "não há nada", que é um número plausível e por isso passa calado.
 * "Best-effort deliberado" (telemetria/auditoria) continua não-bloqueante, mas
 * com log.
 *
 * Cada caso aqui falharia antes da correção: a promise resolvia normalmente.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('servicos-erro').client };
});

vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const db = getSharedSupabaseMock('servicos-erro');
const erroRls = { message: 'permission denied', code: '42501' };

describe('services não engolem erro de banco', () => {
  beforeEach(() => {
    db.reset();
    db.setResult({ data: null, error: null });
  });

  describe('knowledgeService', () => {
    it('listVectorIndexes lança em vez de devolver lista vazia', async () => {
      db.setTableResult('vector_indexes', { data: null, error: erroRls });
      const { listVectorIndexes } = await import('@/services/knowledgeService');
      await expect(listVectorIndexes()).rejects.toMatchObject({ code: '42501' });
    });

    it('listPromptVersions lança em vez de devolver lista vazia', async () => {
      db.setTableResult('prompt_versions', { data: null, error: erroRls });
      const { listPromptVersions } = await import('@/services/knowledgeService');
      await expect(listPromptVersions('agente-1')).rejects.toMatchObject({ code: '42501' });
    });

    it('deleteDocument barrado no documento NÃO apaga os chunks dele', async () => {
      db.setTableResult('documents', { data: null, error: erroRls });
      const { deleteDocument } = await import('@/services/knowledgeService');
      await expect(deleteDocument('doc-1')).rejects.toMatchObject({ code: '42501' });
      // O documento vai primeiro: na ordem inversa, a recusa dele (que a RLS dá até sem
      // erro) deixava na lista um documento já sem nenhum trecho para a busca (A0305).
      expect(db.calls.from).not.toHaveBeenCalledWith('chunks');
    });

    it('deleteDocument lança quando os chunks não foram apagados', async () => {
      db.setTableResult('documents', { data: [{ id: 'doc-1' }], error: null });
      db.setTableResult('chunks', { data: null, error: erroRls });
      const { deleteDocument } = await import('@/services/knowledgeService');
      await expect(deleteDocument('doc-1')).rejects.toMatchObject({ code: '42501' });
    });

    it('updateKBCounts lança quando a contagem não foi gravada', async () => {
      db.setTableResult('knowledge_bases', { data: null, error: erroRls });
      const { updateKBCounts } = await import('@/services/knowledgeService');
      await expect(updateKBCounts('kb-1', 1, 2)).rejects.toMatchObject({ code: '42501' });
    });
  });

  describe('monitoringService', () => {
    it('getAgentsForFilter lança em vez de devolver dropdown vazio', async () => {
      db.setTableResult('agents', { data: null, error: erroRls });
      const { getAgentsForFilter } = await import('@/services/monitoringService');
      await expect(getAgentsForFilter()).rejects.toMatchObject({ code: '42501' });
    });

    it('deleteAlertRule lança quando a regra não foi apagada', async () => {
      db.setTableResult('alert_rules', { data: null, error: erroRls });
      const { deleteAlertRule } = await import('@/services/monitoringService');
      await expect(deleteAlertRule('regra-1')).rejects.toMatchObject({ code: '42501' });
    });

    it('toggleAlertRule lança quando o estado não foi gravado', async () => {
      db.setTableResult('alert_rules', { data: null, error: erroRls });
      const { toggleAlertRule } = await import('@/services/monitoringService');
      await expect(toggleAlertRule('regra-1', false)).rejects.toMatchObject({ code: '42501' });
    });
  });

  describe('workflowsService', () => {
    it('deleteWorkflow falha nos passos e NÃO apaga o workflow', async () => {
      db.setTableResult('workflow_steps', { data: null, error: erroRls });
      const { deleteWorkflow } = await import('@/services/workflowsService');
      await expect(deleteWorkflow('wf-1')).rejects.toMatchObject({ code: '42501' });
      expect(db.calls.from).not.toHaveBeenCalledWith('workflows');
    });
  });

  describe('queueManagerService', () => {
    it('deleteQueue falha nos itens e NÃO apaga a fila', async () => {
      db.setTableResult('queue_items', { data: null, error: erroRls });
      const { deleteQueue } = await import('@/services/queueManagerService');
      await expect(deleteQueue('fila-1')).rejects.toMatchObject({ code: '42501' });
      expect(db.calls.from).not.toHaveBeenCalledWith('task_queues');
    });

    it('dequeue lança quando não dá para contar os itens em processamento', async () => {
      db.setTableResult('task_queues', {
        data: { id: 'fila-1', is_paused: false, max_concurrency: 1, strategy: 'fifo' },
        error: null,
      });
      db.setTableResult('queue_items', { data: null, error: erroRls });
      const { dequeue } = await import('@/services/queueManagerService');
      await expect(dequeue('fila-1', 'worker-1')).rejects.toMatchObject({ code: '42501' });
    });
  });

  describe('alertRulesService', () => {
    it('list lança; o que já estava no cache continua servido pelo peek', async () => {
      localStorage.clear();
      db.setTableResult('alert_rules', { data: null, error: erroRls });
      const { alertRulesService } = await import('@/services/alertRulesService');
      await expect(alertRulesService.list(null, 'agente-1')).rejects.toMatchObject(erroRls);
      localStorage.setItem('nexus.alert_rules.local.agente-1', JSON.stringify([{ id: 'r1' }]));
      expect(alertRulesService.peek(null, 'agente-1')).toMatchObject([{ id: 'r1' }]);
      localStorage.clear();
    });
  });

  describe('rbacService', () => {
    it('getPermissionsForRole lança em vez de dizer que o papel não tem permissão', async () => {
      db.setTableResult('roles', { data: null, error: erroRls });
      const { getPermissionsForRole } = await import('@/services/rbacService');
      await expect(getPermissionsForRole('viewer')).rejects.toMatchObject({ code: '42501' });
    });
  });

  describe('billingService', () => {
    it('getBudget lança em vez de devolver null como se não houvesse teto', async () => {
      db.setTableResult('budgets', { data: null, error: erroRls });
      const { getBudget } = await import('@/services/billingService');
      await expect(getBudget('ws-1')).rejects.toMatchObject({ code: '42501' });
    });
  });
});
