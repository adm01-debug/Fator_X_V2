/**
 * Etapa 219: "não pertence a workspace" e "vazio" são estados legítimos; só o erro
 * do banco é erro. O securityService já tinha o teste; faltavam auditLog e pentest.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('sem-ws-external').client };
});

vi.mock('@/integrations/supabase/client', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabase: m.getSharedSupabaseMock('sem-ws-local').client };
});

const logError = vi.fn();
vi.mock('@/lib/logger', () => ({
  logger: {
    error: (...a: unknown[]) => logError(...a),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

const ext = getSharedSupabaseMock('sem-ws-external');
const local = getSharedSupabaseMock('sem-ws-local');

describe('sem workspace não é erro', () => {
  beforeEach(() => {
    ext.reset();
    local.reset();
    ext.setResult({ data: null, error: null });
    logError.mockClear();
  });

  it('logAudit grava com workspace nulo, sem registrar erro', async () => {
    const { logAudit } = await import('@/services/auditLogService');
    await logAudit({ action: 'delete', resource_type: 'agent' });

    // A trilha é gravada pela RPC: as tabelas de auditoria não aceitam insert direto.
    expect(ext.calls.rpc).toHaveBeenCalledWith('log_audit_entry', {
      p_action: 'delete',
      p_entity_type: 'agent',
      p_metadata: expect.objectContaining({ workspace_id: null }),
    });
    expect(logError).not.toHaveBeenCalled();
  });

  it('pentest: sem linhas devolve lista vazia', async () => {
    ext.setResult({ data: [], error: null });
    const { listEngagements, listFindings } = await import('@/services/pentestService');
    await expect(listEngagements('ws')).resolves.toEqual([]);
    await expect(listFindings('ws')).resolves.toEqual([]);
  });

  it('pentest: erro do banco é propagado, não vira lista vazia', async () => {
    ext.setResult({ data: null, error: { message: 'rls negou' } });
    const { listEngagements, listFindings } = await import('@/services/pentestService');
    await expect(listEngagements('ws')).rejects.toMatchObject({ message: 'rls negou' });
    await expect(listFindings('ws')).rejects.toMatchObject({ message: 'rls negou' });
  });
});
