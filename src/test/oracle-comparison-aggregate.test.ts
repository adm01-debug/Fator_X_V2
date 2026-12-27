/**
 * Oracle Comparison aggregate logic tests (T20.5)
 *
 * The reduce-style aggregation in OracleComparisonPanel decides:
 *  - which run is the winner (highest confidence_score)
 *  - total cost / tokens / avg latency across successful runs
 *  - what shape the export JSON has
 *
 * As contas são inline no componente. Este arquivo testava cópias delas escritas aqui, então
 * nenhuma mudança no painel o reprovava: agora ele roda a comparação e lê o que a tela mostra.
 */
import { createElement } from 'react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const h = vi.hoisted(() => ({ invoke: vi.fn(), success: vi.fn(), warning: vi.fn(), error: vi.fn() }));
vi.mock('@/services/llmGatewayService', () => ({ invokeTracedFunction: h.invoke }));
vi.mock('sonner', () => ({ toast: { success: h.success, warning: h.warning, error: h.error } }));

import { OracleComparisonPanel } from '@/components/oracle/OracleComparisonPanel';
import { ORACLE_MODES } from '@/stores/oracleStore';

type Modo = 'council' | 'researcher' | 'advisor';
type Execucao = { conf?: number | null; cost?: number; tokens?: number; duration?: number } | Error;

/** Roda a comparação com um resultado por modo; `duration` avança o relógio como a chamada faria. */
async function comparar(porModo: Partial<Record<Modo, Execucao>>) {
  h.invoke.mockImplementation(async (_fn: string, body: { mode: Modo }) => {
    const e = porModo[body.mode] ?? new Error('modo sem resposta');
    if (e instanceof Error) {
      vi.setSystemTime(Date.now() + 99_999);
      throw e;
    }
    vi.setSystemTime(Date.now() + (e.duration ?? 1000));
    return {
      confidence_score: e.conf === undefined ? 80 : e.conf,
      consensus_degree: 75,
      final_response: `response from ${body.mode}`,
      metrics: { total_cost_usd: e.cost ?? 0, total_tokens: e.tokens ?? 0, models_used: 3 },
    };
  });
  render(createElement(OracleComparisonPanel));
  await userEvent.type(screen.getByPlaceholderText('Qual cenário você deseja comparar?'), 'test question');
  await userEvent.click(screen.getByRole('button', { name: /INICIAR BENCHMARK/ }));
  await waitFor(() => expect(h.success.mock.calls.length + h.warning.mock.calls.length).toBe(1));
}

/** Valor do cartão de resumo com este rótulo. */
const resumo = (rotulo: string) => screen.getByText(rotulo).previousElementSibling?.textContent;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-27T12:00:00Z') });
});
afterEach(() => vi.unstubAllGlobals());

describe('Oracle Comparison — vencedor', () => {
  it('sem nenhuma execução bem-sucedida não há vencedor nem resumo', async () => {
    await comparar({});
    expect(screen.queryByText('Melhor Algoritmo')).not.toBeInTheDocument();
    expect(h.warning).toHaveBeenCalledWith('0/3 modos completaram');
  });

  it('picks the run with highest confidence_score', async () => {
    await comparar({ council: { conf: 70 }, researcher: { conf: 95 }, advisor: { conf: 85 } });
    expect(resumo('Melhor Algoritmo')).toBe(ORACLE_MODES.researcher.label);
    expect(h.success).toHaveBeenCalledWith('Comparação completa: 3 modos');
  });

  it('ignores failed runs even if they would have higher confidence', async () => {
    await comparar({ council: { conf: 50 }, researcher: new Error('fora do ar'), advisor: { conf: 40 } });
    expect(resumo('Melhor Algoritmo')).toBe(ORACLE_MODES.council.label);
    expect(screen.getByText('fora do ar')).toBeInTheDocument();
    expect(h.warning).toHaveBeenCalledWith('2/3 modos completaram');
  });

  it('returns first run when all confidences are tied', async () => {
    await comparar({ council: { conf: 80 }, researcher: { conf: 80 }, advisor: { conf: 80 } });
    expect(resumo('Melhor Algoritmo')).toBe(ORACLE_MODES.council.label);
  });

  it('sem confiança em nenhum resultado, não inventa vencedor', async () => {
    await comparar({ council: { conf: null }, researcher: { conf: null }, advisor: { conf: null } });
    expect(resumo('Melhor Algoritmo')).toBe('—');
  });
});

describe('Oracle Comparison — aggregate', () => {
  it('sums cost and tokens across successful runs', async () => {
    await comparar({
      council: { cost: 0.01, tokens: 100 },
      researcher: { cost: 0.02, tokens: 250 },
      advisor: { cost: 0.005, tokens: 50 },
    });
    expect(resumo('Custo Total')).toBe('$0.0350');
    expect(resumo('Volume Tokens')).toBe('400');
  });

  it('computes average latency (not sum)', async () => {
    await comparar({
      council: { duration: 1000 },
      researcher: { duration: 3000 },
      advisor: { duration: 2000 },
    });
    expect(resumo('Latência Média')).toBe('2.0s');
  });

  it('excludes failed runs from aggregation', async () => {
    await comparar({ council: { cost: 0.01, tokens: 100, duration: 1000 } });
    expect(resumo('Custo Total')).toBe('$0.0100');
    expect(resumo('Volume Tokens')).toBe('100');
    expect(resumo('Latência Média')).toBe('1.0s'); // os 99,9 s das que falharam não entram
  });
});

describe('Oracle Comparison — export shape', () => {
  it('export payload has expected fields', async () => {
    let arquivo: Blob | null = null;
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: (b: Blob) => {
          arquivo = b;
          return 'blob:teste';
        },
        revokeObjectURL: vi.fn(),
      }),
    );
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await comparar({ council: { conf: 80, cost: 0.01, tokens: 100, duration: 1000 }, researcher: new Error('caiu') });
    await userEvent.click(screen.getByRole('button', { name: /Exportar Análise JSON/ }));

    const texto = await new Promise<string>((resolve) => {
      const leitor = new FileReader();
      leitor.onload = () => resolve(String(leitor.result));
      leitor.readAsText(arquivo as unknown as Blob);
    });
    const payload = JSON.parse(texto);
    expect(payload.query).toBe('test question');
    expect(payload.runs).toHaveLength(3);
    expect(payload.runs[0]).toEqual({
      mode: 'council',
      preset_id: 'executive',
      status: 'success',
      duration_ms: 1000,
      confidence_score: 80,
      consensus_degree: 75,
      final_response: 'response from council',
      metrics: { total_cost_usd: 0.01, total_tokens: 100, models_used: 3 },
    });
    expect(payload.runs[1]).toMatchObject({ mode: 'researcher', status: 'failed', error: 'caiu' });
  });
});
