/**
 * monitoringService tests
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('monitoring').client };
});
vi.mock('@/integrations/supabase/client', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabase: m.getSharedSupabaseMock('monitoring').client };
});
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const db = getSharedSupabaseMock('monitoring');
const negado = { message: 'negado pela RLS' };

beforeEach(() => {
  db.reset();
  db.setResult({ data: [], error: null });
});

describe('monitoringService exports', () => {
  it('module exports the documented public surface', async () => {
    const mod = await import('@/services/monitoringService');
    expect(typeof mod.getAgentTraces).toBe('function');
    expect(typeof mod.getSessions).toBe('function');
    expect(typeof mod.getSessionTraces).toBe('function');
    expect(typeof mod.getTraceEvents).toBe('function');
    expect(typeof mod.getAlerts).toBe('function');
    expect(typeof mod.resolveAlert).toBe('function');
    expect(typeof mod.getAgentsForFilter).toBe('function');
    expect(typeof mod.getDashboardMetrics).toBe('function');
    expect(typeof mod.getRecentTraceEvents).toBe('function');
  });
});

describe('monitoringService — acesso a dados', () => {
  it('getAlerts filtra por gravidade e situação, com teto', async () => {
    db.setTableResult('alerts', { data: [{ id: 'al1' }], error: null });
    const { getAlerts } = await import('@/services/monitoringService');
    expect(await getAlerts({ severity: 'critical', acknowledged: false, limit: 5 })).toEqual([
      { id: 'al1' },
    ]);
    expect(db.calls.from).toHaveBeenCalledWith('alerts');
    expect(db.calls.eq.mock.calls).toEqual([
      ['severity', 'critical'],
      ['is_resolved', false],
    ]);
    expect(db.calls.order).toHaveBeenCalledWith('created_at', { ascending: false });
    expect(db.calls.limit).toHaveBeenCalledWith(5);
  });

  it('resolveAlert fecha só o alerta pedido, com a hora', async () => {
    const { resolveAlert } = await import('@/services/monitoringService');
    await resolveAlert('al1');
    expect(db.calls.update).toHaveBeenCalledWith({
      is_resolved: true,
      resolved_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
    });
    expect(db.calls.eq).toHaveBeenCalledWith('id', 'al1');
  });

  it.each([
    ['getSessionTraces', 'session_traces', 'session_id'],
    ['getTraceEvents', 'trace_events', 'session_trace_id'],
  ] as const)('%s lê só a sessão pedida, na ordem em que aconteceu, com o total', async (fn, tabela, coluna) => {
    db.setTableResult(tabela, { data: [{ id: 'x' }], error: null, count: 700 });
    const mod = await import('@/services/monitoringService');
    expect(await mod[fn]('s1', 500, 500)).toEqual({ data: [{ id: 'x' }], total: 700 });
    expect(db.calls.eq).toHaveBeenCalledWith(coluna, 's1');
    expect(db.calls.order).toHaveBeenCalledWith('created_at', { ascending: true });
    expect(db.calls.range).toHaveBeenCalledWith(500, 999);
  });

  it('getAgentsForFilter busca por parte do nome no banco', async () => {
    const { getAgentsForFilter } = await import('@/services/monitoringService');
    await getAgentsForFilter('venda');
    expect(db.calls.ilike).toHaveBeenCalledWith('name', '%venda%');
    expect(db.calls.select).toHaveBeenCalledWith('id, name', { count: 'exact' });
  });

  it('TraceEvent type is exported', async () => {
    db.setResult({ data: null, error: negado });
    const mod = await import('@/services/monitoringService');
    // Falha de leitura nunca vira "nenhum alerta" nem "nenhum evento".
    await expect(mod.getRecentTraceEvents()).rejects.toMatchObject(negado);
    await expect(mod.getAlerts({})).rejects.toMatchObject(negado);
    await expect(mod.resolveAlert('al1')).rejects.toMatchObject(negado);
    await expect(mod.getSessionTraces('s1')).rejects.toMatchObject(negado);
    await expect(mod.getTraceEvents('t1')).rejects.toMatchObject(negado);
    await expect(mod.getAgentsForFilter()).rejects.toMatchObject(negado);
    await expect(mod.getDashboardMetrics()).rejects.toMatchObject(negado);
  });
});
