/**
 * approvalService — a fila de aprovação crítica não pode falhar em silêncio.
 *
 * Antes desta suíte, `listPendingApprovals` destruturava só `{ data }` e devolvia
 * `?? []`, e `rejectWorkflowRun` não destruturava nada. Efeito medido no consumidor
 * (`src/components/deployments/ApprovalQueuePanel.tsx`): RLS negada ou id inexistente
 * produziam "Rejeitado" em verde, e a fila inteira desaparecia da tela como se não
 * houvesse nada pendente.
 *
 * Convenção fixada aqui e copiada pelas etapas seguintes: leitura consumida por
 * `useQuery` e qualquer escrita destruturam `{ error }` e lançam. Quem renderiza o
 * erro é a tela, não o service.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('approval-service').client };
});

// `approveWorkflowRun` chama `supabase.functions.invoke` (client de auth, ADR-006).
// Não é alvo desta etapa, mas o módulo precisa carregar.
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: vi.fn() } },
}));

vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const db = getSharedSupabaseMock('approval-service');

describe('approvalService', () => {
  beforeEach(() => {
    db.reset();
    db.setResult({ data: [], error: null });
  });

  describe('listPendingApprovals', () => {
    it('propaga o erro do banco em vez de devolver lista vazia', async () => {
      db.setTableResult('workflow_runs', {
        data: null,
        error: { message: 'permission denied for table workflow_runs', code: '42501' },
      });
      const { listPendingApprovals } = await import('@/services/approvalService');

      await expect(listPendingApprovals()).rejects.toMatchObject({ code: '42501' });
    });

    it('devolve as execuções aguardando aprovação', async () => {
      db.setTableResult('workflow_runs', {
        data: [{ id: 'r1', workflow_id: 'w1', status: 'awaiting_approval' }],
        error: null,
      });
      const { listPendingApprovals } = await import('@/services/approvalService');

      const pendentes = await listPendingApprovals();
      expect(pendentes).toHaveLength(1);
      expect(pendentes[0].id).toBe('r1');
      expect(db.calls.from).toHaveBeenCalledWith('workflow_runs');
      expect(db.calls.eq).toHaveBeenCalledWith('status', 'awaiting_approval');
    });

    it('devolve lista vazia quando o banco responde sem dado e sem erro', async () => {
      db.setTableResult('workflow_runs', { data: null, error: null });
      const { listPendingApprovals } = await import('@/services/approvalService');

      await expect(listPendingApprovals()).resolves.toEqual([]);
    });
  });

  describe('rejectWorkflowRun', () => {
    it('propaga o erro da escrita em vez de deixar a tela dizer "Rejeitado"', async () => {
      db.setTableResult('workflow_runs', {
        data: null,
        error: { message: 'new row violates row-level security policy', code: '42501' },
      });
      const { rejectWorkflowRun } = await import('@/services/approvalService');

      await expect(rejectWorkflowRun('r1', 'fora de escopo')).rejects.toMatchObject({
        code: '42501',
      });
    });

    it('grava status failed com o motivo da rejeição', async () => {
      db.setTableResult('workflow_runs', { data: [{ id: 'r1' }], error: null });
      const { rejectWorkflowRun } = await import('@/services/approvalService');

      await rejectWorkflowRun('r1', 'fora de escopo');

      expect(db.calls.update).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'failed',
          error: 'Rejected by human: fora de escopo',
        }),
      );
      expect(db.calls.eq).toHaveBeenCalledWith('id', 'r1');
    });

    it('falha quando a RLS filtrou a linha, em vez de anunciar a rejeição', async () => {
      db.setTableResult('workflow_runs', { data: [], error: null });
      const { rejectWorkflowRun } = await import('@/services/approvalService');

      await expect(rejectWorkflowRun('r1', '')).rejects.toThrow('não foi gravada');
    });
  });
});
