/**
 * SLO por edge function — painel `/slo`.
 *
 * `fetchEdgeSloSummary` e o painel de SLO por edge vieram da branch do fold
 * (trabalho da `pr554`/`feat-telemetria-slo`) sem nenhum teste: a unica prova
 * de que a RPC `get_edge_slo_summary` e a view `edge_function_slo` existem
 * era ler o tipo gerado do banco. Aqui a ligacao fica presa dos dois lados —
 * a RPC e chamada com a janela pedida e o erro sobe em vez de virar painel
 * vazio (que seria indistinguivel de "nenhuma invocacao na janela").
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/integrations/supabase/client', async () => {
  const { getSharedSupabaseMock } = await import('@/test/utils/supabaseMock');
  return { supabase: getSharedSupabaseMock('slo-service').client };
});

vi.mock('@/integrations/supabase/externalClient', async () => {
  const { getSharedSupabaseMock } = await import('@/test/utils/supabaseMock');
  return { supabaseExternal: getSharedSupabaseMock('slo-service').client };
});

import { fetchEdgeSloSummary } from '@/lib/slo/sloService';
import { getSharedSupabaseMock } from '@/test/utils/supabaseMock';

const db = getSharedSupabaseMock('slo-service');

describe('fetchEdgeSloSummary', () => {
  beforeEach(() => {
    db.reset();
  });

  it('chama a RPC get_edge_slo_summary com a janela pedida', async () => {
    db.setRpcResult('get_edge_slo_summary', {
      data: { total: 10, erros: 1, por_funcao: [], disponivel: true },
      error: null,
    });

    const resumo = await fetchEdgeSloSummary(6);

    expect(db.calls.rpc).toHaveBeenCalledWith('get_edge_slo_summary', { p_window_hours: 6 });
    expect(resumo.disponivel).toBe(true);
  });

  it('usa 24h quando a janela nao e informada', async () => {
    db.setRpcResult('get_edge_slo_summary', {
      data: { total: 0, erros: 0, por_funcao: [], disponivel: false },
      error: null,
    });

    await fetchEdgeSloSummary();

    expect(db.calls.rpc).toHaveBeenCalledWith('get_edge_slo_summary', { p_window_hours: 24 });
  });

  it('erro da RPC propaga em vez de devolver painel vazio', async () => {
    db.setRpcResult('get_edge_slo_summary', {
      data: null,
      error: { message: 'function get_edge_slo_summary does not exist' },
    });

    await expect(fetchEdgeSloSummary(24)).rejects.toThrow(
      'function get_edge_slo_summary does not exist',
    );
  });
});
