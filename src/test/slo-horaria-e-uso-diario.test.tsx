/**
 * Cobre as duas leituras abertas em 17/12/2026 para objetos que o schema
 * declarava sem nenhuma tela: `slo_metrics_hourly` e
 * `get_workspace_daily_usage_v2`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const WS = '11111111-1111-1111-1111-111111111111';

const mocks = vi.hoisted(() => {
  const terminal = { data: null as unknown, error: null as unknown };
  const builder: Record<string, unknown> = {};
  const metodos = ['select', 'eq', 'gte', 'order', 'limit', 'range', 'maybeSingle'];
  for (const m of metodos) builder[m] = vi.fn(() => builder);
  (builder as { then: unknown }).then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve({ ...terminal }).then(resolve);
  // maybeSingle é terminador: resolve direto
  builder.maybeSingle = vi.fn(() => Promise.resolve({ ...terminal }));
  return { from: vi.fn(() => builder), rpc: vi.fn(), builder, terminal, metodos };
});

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { from: mocks.from, rpc: mocks.rpc },
}));

vi.mock('@/hooks/use-data', () => ({
  useWorkspaceId: () => ({ data: WS, isLoading: false }),
}));

// Radix Select depende de APIs de ponteiro que o jsdom não implementa.
vi.mock('@/components/ui/select', async () => {
  const React = await import('react');
  type Kid = { children?: React.ReactNode };
  const frag = ({ children }: Kid) => React.createElement(React.Fragment, null, children);
  return {
    Select: frag,
    SelectContent: frag,
    SelectItem: frag,
    SelectTrigger: frag,
    SelectValue: () => null,
  };
});

import {
  lerSerieHoraria,
  piorHoraPorP95,
  totaisDaJanela,
  MAX_BUCKETS,
  type BucketHorario,
} from '@/services/sloHourlyService';
import { getUsoDiario } from '@/services/billingService';
import { SloHourlySeriesPanel } from '@/components/slo/SloHourlySeriesPanel';
import { DailyUsagePanel } from '@/components/billing/DailyUsagePanel';

function responder(data: unknown, error: unknown = null) {
  mocks.terminal.data = data;
  mocks.terminal.error = error;
  (mocks.builder.maybeSingle as ReturnType<typeof vi.fn>).mockImplementation(() =>
    Promise.resolve({ data, error }),
  );
}

function renderizar(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const bucket = (over: Partial<BucketHorario>): BucketHorario => ({
  bucket_hour: '2026-12-17T01:00:00Z',
  agent_id: null,
  total_traces: 10,
  error_count: 0,
  success_rate: 1,
  p50_latency_ms: 100,
  p95_latency_ms: 200,
  p99_latency_ms: 300,
  total_tokens: 1000,
  total_cost_usd: 0.01,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  for (const m of mocks.metodos) {
    if (m === 'maybeSingle') continue;
    (mocks.builder[m] as ReturnType<typeof vi.fn>).mockImplementation(() => mocks.builder);
  }
  responder(null, null);
});

describe('sloHourlyService', () => {
  it('filtra pela janela, com teto de 7 dias', async () => {
    responder([bucket({})]);
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-17T12:00:00Z') });
    try {
      await lerSerieHoraria(1000);
      await lerSerieHoraria(24);
    } finally {
      vi.useRealTimers();
    }

    expect(mocks.from).toHaveBeenCalledWith('slo_metrics_hourly');
    expect((mocks.builder.gte as ReturnType<typeof vi.fn>).mock.calls).toEqual([
      ['bucket_hour', '2026-12-10T12:00:00.000Z'], // 1000 h pedidas, 168 h (7 dias) no máximo
      ['bucket_hour', '2026-12-16T12:00:00.000Z'],
    ]);
    expect(MAX_BUCKETS).toBe(168);
  });

  it('soma os grupos da mesma hora e calcula o sucesso em fração', async () => {
    responder([
      bucket({ agent_id: 'a', total_traces: 90, error_count: 0, success_rate: 100, p95_latency_ms: 100 }), // prettier-ignore
      bucket({ agent_id: 'b', total_traces: 10, error_count: 5, success_rate: 50, p95_latency_ms: 900 }), // prettier-ignore
    ]);
    const { linhas } = await lerSerieHoraria(24);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ total_traces: 100, success_rate: 0.95, p95_latency_ms: 900, grupos: 2 }); // prettier-ignore
  });

  it('lê a janela inteira quando passa de uma página', async () => {
    const pagina = Array.from({ length: 1000 }, (_, i) => bucket({ agent_id: `a${i}`, total_traces: 1 }));
    let chamada = 0;
    (mocks.builder as { then: unknown }).then = (resolve: (v: unknown) => unknown) =>
      Promise.resolve({ data: chamada++ === 0 ? pagina : pagina.slice(0, 7), error: null }).then(resolve); // prettier-ignore
    try {
      const { linhas } = await lerSerieHoraria(24);
      expect(totaisDaJanela(linhas).traces).toBe(1007);
    } finally {
      (mocks.builder as { then: unknown }).then = (resolve: (v: unknown) => unknown) =>
        Promise.resolve({ ...mocks.terminal }).then(resolve);
    }
  });

  it('restringe a um agente quando pedido', async () => {
    responder([]);
    await lerSerieHoraria(24, 'ag-1');
    expect(mocks.builder.eq).toHaveBeenCalledWith('agent_id', 'ag-1');
  });

  it('view ausente vira disponibilidade', async () => {
    responder(null, { code: '42P01' });
    const r = await lerSerieHoraria(24);
    expect(r).toEqual({ objeto: 'slo_metrics_hourly', disponibilidade: 'ausente', linhas: [] });
  });

  it('piorHoraPorP95 ignora bucket sem p95 e sem tráfego', () => {
    const linhas = [
      bucket({ bucket_hour: '2026-12-17T01:00:00Z', p95_latency_ms: 200 }),
      bucket({ bucket_hour: '2026-12-17T02:00:00Z', p95_latency_ms: 9000, total_traces: 0 }),
      bucket({ bucket_hour: '2026-12-17T03:00:00Z', p95_latency_ms: null }),
      bucket({ bucket_hour: '2026-12-17T04:00:00Z', p95_latency_ms: 800 }),
    ];
    expect(piorHoraPorP95(linhas)?.bucket_hour).toBe('2026-12-17T04:00:00Z');
    expect(piorHoraPorP95([])).toBeNull();
    expect(piorHoraPorP95([bucket({ total_traces: 0, p95_latency_ms: null })])).toBeNull();
  });

  it('totaisDaJanela soma e calcula taxa de sucesso', () => {
    const t = totaisDaJanela([
      bucket({ total_traces: 10, error_count: 1, total_cost_usd: 0.5, total_tokens: 100 }),
      bucket({ total_traces: 10, error_count: 1, total_cost_usd: 0.5, total_tokens: 100 }),
    ]);
    expect(t).toEqual({ traces: 20, erros: 2, custoUsd: 1, tokens: 200, taxaSucesso: 0.9 });
  });

  it('janela sem tráfego não divide por zero', () => {
    expect(totaisDaJanela([]).taxaSucesso).toBeNull();
  });
});

describe('getUsoDiario', () => {
  it('chama a RPC com workspace e janela', async () => {
    mocks.rpc.mockResolvedValue({
      data: [{ usage_date: '2026-12-16', total_tokens: 10, total_cost_usd: 0.02 }],
      error: null,
    });

    const r = await getUsoDiario(WS, 7);

    expect(mocks.rpc).toHaveBeenCalledWith('get_workspace_daily_usage_v2', {
      p_workspace_id: WS,
      p_days: 7,
    });
    expect(r.linhas).toHaveLength(1);
  });

  it('RPC inexistente vira ausente em vez de erro de tela', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202' } });
    const r = await getUsoDiario(WS);
    expect(r.disponibilidade).toBe('ausente');
  });
});

describe('telas', () => {
  it('SloHourlySeriesPanel mostra a pior hora e marca a hora ruim', async () => {
    responder([
      bucket({ bucket_hour: '2026-12-17T01:00:00Z', p95_latency_ms: 150, success_rate: 1 }),
      bucket({
        bucket_hour: '2026-12-17T02:00:00Z',
        p95_latency_ms: 4200,
        success_rate: 80, // a view entrega de 0 a 100
        error_count: 2,
      }),
    ]);

    renderizar(<SloHourlySeriesPanel />);

    expect(await screen.findByText(/pior hora:/)).toBeInTheDocument();
    expect(screen.getAllByText(/p95 4200 ms/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('80.0%')).toBeInTheDocument();
  });

  it('SloHourlySeriesPanel diz quando a view não existe', async () => {
    responder(null, { code: '42P01' });

    renderizar(<SloHourlySeriesPanel />);

    expect(await screen.findByText(/não existe no banco/)).toBeInTheDocument();
    expect(screen.getByText('slo_metrics_hourly')).toBeInTheDocument();
  });

  it('DailyUsagePanel mostra o total e o dia de pico', async () => {
    mocks.rpc.mockResolvedValue({
      data: [
        { usage_date: '2026-12-15', total_tokens: 100, total_cost_usd: 0.1 },
        { usage_date: '2026-12-16', total_tokens: 900, total_cost_usd: 1.4 },
      ],
      error: null,
    });

    renderizar(<DailyUsagePanel />);

    expect(await screen.findByText(/US\$ 1\.5000 no período/)).toBeInTheDocument();
    expect(screen.getByText(/pico: 16\/12\/2026/)).toBeInTheDocument();
  });
});
