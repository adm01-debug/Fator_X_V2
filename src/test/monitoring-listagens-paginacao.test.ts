/**
 * Etapa 251 — getAgentsForFilter e listAlertRules.
 *
 * O dropdown de agentes baixava o workspace inteiro a cada abertura da tela;
 * as regras de alerta saíam sem limite. O caso do dropdown também cobre a busca
 * server-side: sem o `ilike`, filtrar por nome voltaria a baixar tudo.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const { fromMock } = vi.hoisted(() => ({ fromMock: vi.fn() }));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { from: fromMock },
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: vi.fn() } },
}));
vi.mock('@/hooks/useCurrentWorkspace', () => ({
  resolveWorkspaceIdAtual: vi.fn().mockResolvedValue('ws-1'),
}));
vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { getAgentsForFilter, listAlertRules } from '@/services/monitoringService';

function builder(resultado: { data: unknown[]; error: null; count: number }) {
  const b = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    ilike: vi.fn(function (this: unknown) {
      return b;
    }),
    order: vi.fn().mockReturnThis(),
    range: vi.fn().mockResolvedValue(resultado),
  };
  return b;
}

beforeEach(() => {
  fromMock.mockReset();
});

describe('etapa 251 — listagens de observabilidade', () => {
  it('getAgentsForFilter limita a 50 e devolve o total do workspace', async () => {
    const b = builder({ data: [{ id: 'a1', name: 'Agente 1' }], error: null, count: 87 });
    fromMock.mockReturnValue(b);

    const r = await getAgentsForFilter();

    expect(b.range).toHaveBeenCalledWith(0, 49);
    expect(r.total).toBe(87);
    expect(r.data).toHaveLength(1);
  });

  it('getAgentsForFilter filtra por nome no servidor quando ha busca', async () => {
    const b = builder({ data: [], error: null, count: 0 });
    fromMock.mockReturnValue(b);

    await getAgentsForFilter('vendas');

    expect(b.ilike).toHaveBeenCalledWith('name', '%vendas%');
  });

  it('getAgentsForFilter sem busca nao aplica ilike', async () => {
    const b = builder({ data: [], error: null, count: 0 });
    fromMock.mockReturnValue(b);

    await getAgentsForFilter();

    expect(b.ilike).not.toHaveBeenCalled();
  });

  it('listAlertRules limita a 50 e devolve o total', async () => {
    const b = builder({ data: [{ id: 'r1' }], error: null, count: 12 });
    fromMock.mockReturnValue(b);

    const r = await listAlertRules();

    expect(b.range).toHaveBeenCalledWith(0, 49);
    expect(r.total).toBe(12);
  });

  it('listAlertRules respeita limit e offset', async () => {
    const b = builder({ data: [], error: null, count: 0 });
    fromMock.mockReturnValue(b);

    await listAlertRules(25, 50);

    expect(b.range).toHaveBeenCalledWith(50, 74);
  });
});
