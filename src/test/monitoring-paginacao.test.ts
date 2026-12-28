/**
 * Etapa 250 — getSessionTraces e getTraceEvents precisam limitar e informar o total.
 *
 * Sem `.range()`, uma sessao longa de agente devolve todos os seus traces de uma vez,
 * com `input` e `output` inteiros do LLM. O caso aqui e o da guarda: se o range sumir
 * ou o total nao for devolvido, o teste falha.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const { rangeMock, fromMock } = vi.hoisted(() => ({
  rangeMock: vi.fn(),
  fromMock: vi.fn(),
}));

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

import { getSessionTraces, getTraceEvents } from '@/services/monitoringService';

function builder(resultado: { data: unknown[]; error: null; count: number }) {
  const encadeavel = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn((from: number, to: number) => {
      rangeMock(from, to);
      return Promise.resolve(resultado);
    }),
  };
  return encadeavel;
}

beforeEach(() => {
  rangeMock.mockClear();
  fromMock.mockReset();
});

describe('etapa 250 — monitoringService limita as consultas de telemetria', () => {
  it('getSessionTraces pede 500 linhas por padrao e devolve o total', async () => {
    const b = builder({ data: [{ id: 't1' }], error: null, count: 3412 });
    fromMock.mockReturnValue(b);

    const r = await getSessionTraces('sess-1');

    expect(b.range).toHaveBeenCalledWith(0, 499);
    expect(rangeMock).toHaveBeenCalledWith(0, 499);
    expect(r.total).toBe(3412);
    expect(r.data).toHaveLength(1);
  });

  it('getSessionTraces respeita limit e offset informados', async () => {
    const b = builder({ data: [], error: null, count: 0 });
    fromMock.mockReturnValue(b);

    await getSessionTraces('sess-1', 100, 200);

    expect(b.range).toHaveBeenCalledWith(200, 299);
  });

  it('getTraceEvents pede 500 linhas por padrao e devolve o total', async () => {
    const b = builder({ data: [{ id: 'e1' }, { id: 'e2' }], error: null, count: 900 });
    fromMock.mockReturnValue(b);

    const r = await getTraceEvents('trace-1');

    expect(b.range).toHaveBeenCalledWith(0, 499);
    expect(r.total).toBe(900);
    expect(r.data).toHaveLength(2);
  });

  it('as duas consultas pedem count exato, sem o qual a tela nao sabe que truncou', async () => {
    const b = builder({ data: [], error: null, count: 0 });
    fromMock.mockReturnValue(b);

    await getSessionTraces('s');
    await getTraceEvents('t');

    for (const chamada of b.select.mock.calls) {
      expect(chamada[1]).toEqual({ count: 'exact' });
    }
  });
});
