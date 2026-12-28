import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Etapa 271 (PERF-06): eram quatro componentes, cada um com o proprio websocket.
// Um canal unico carrega os quatro `.on()`; o risco da fusao e perder um deles
// em silencio (alerta que nao dispara nao gera erro), entao estes testes
// disparam um payload por tabela e conferem o toast com o texto de cada um.

const mocks = vi.hoisted(() => ({
  handlers: [] as Array<{ tabela: string; filtro?: string; cb: (p: unknown) => void }>,
  canais: [] as string[],
  on: vi.fn(),
  subscribe: vi.fn(),
  removeChannel: vi.fn(),
  toast: Object.assign(vi.fn(), {
    error: vi.fn(),
    warning: vi.fn(),
    success: vi.fn(),
  }),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    channel: (nome: string) => {
      mocks.canais.push(nome);
      const canal = {
        on: (_tipo: string, opts: { table: string; filter?: string }, cb: (p: unknown) => void) => {
          mocks.handlers.push({ tabela: opts.table, filtro: opts.filter, cb });
          return canal;
        },
        subscribe: mocks.subscribe,
      };
      return canal;
    },
    removeChannel: mocks.removeChannel,
  },
}));

vi.mock('sonner', () => ({ toast: mocks.toast }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' } }),
}));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn() } }));

import { RealtimeAlertsMounter } from '@/components/shared/RealtimeAlertsMounter';

function montar() {
  return render(
    <MemoryRouter>
      <RealtimeAlertsMounter />
    </MemoryRouter>,
  );
}

function disparar(tabela: string, row: Record<string, unknown>) {
  const h = mocks.handlers.find((x) => x.tabela === tabela);
  if (!h) throw new Error(`sem handler para ${tabela}`);
  h.cb({ new: row });
}

beforeEach(() => {
  mocks.handlers.length = 0;
  mocks.canais.length = 0;
  mocks.toast.mockClear();
  mocks.toast.error.mockClear();
  mocks.toast.warning.mockClear();
  mocks.toast.success.mockClear();
  mocks.subscribe.mockClear();
  mocks.removeChannel.mockClear();
});

describe('RealtimeAlertsMounter (etapa 271)', () => {
  it('abre um canal unico com os quatro handlers', () => {
    montar();
    expect(mocks.canais).toEqual(['global-alerts']);
    expect(mocks.handlers.map((h) => h.tabela).sort()).toEqual([
      'budget_events',
      'cost_alerts',
      'incident_runs',
      'synthetic_results',
    ]);
    expect(mocks.subscribe).toHaveBeenCalledTimes(1);
  });

  it('preserva o filtro de falha do synthetic check', () => {
    montar();
    const h = mocks.handlers.find((x) => x.tabela === 'synthetic_results');
    expect(h?.filtro).toBe('success=eq.false');
  });

  it('toast do synthetic check falho', () => {
    montar();
    disparar('synthetic_results', { check_id: 'c1', error_message: 'timeout', latency_ms: 900 });
    expect(mocks.toast.error).toHaveBeenCalledWith(
      'Synthetic check falhou',
      expect.objectContaining({ description: 'timeout', duration: 8000 }),
    );
  });

  it('toast de anomalia critica de custo', () => {
    montar();
    disparar('cost_alerts', {
      severity: 'critical',
      scope_label: 'Prod',
      observed_cost_usd: 10,
      baseline_cost_usd: 1,
      z_score: 4.2,
    });
    expect(mocks.toast.error).toHaveBeenCalledWith(
      'Anomalia crítica de custo — Prod',
      expect.objectContaining({ duration: 10000 }),
    );
  });

  it('toast de anomalia nao critica usa warning', () => {
    montar();
    disparar('cost_alerts', {
      severity: 'warning',
      scope_label: null,
      observed_cost_usd: 5,
      baseline_cost_usd: 1,
      z_score: 2,
    });
    expect(mocks.toast.warning).toHaveBeenCalledWith(
      'Anomalia de custo — Workspace',
      expect.objectContaining({ duration: 8000 }),
    );
  });

  it('os quatro tipos de budget_events, com as duracoes originais', () => {
    montar();
    const base = { period: 'daily', period_spend_usd: 100, period_limit_usd: 100, pct_used: 100 };

    disparar('budget_events', { ...base, event_type: 'hard_block' });
    expect(mocks.toast.error).toHaveBeenLastCalledWith(
      'Orçamento esgotado — chamadas bloqueadas',
      expect.objectContaining({ duration: 12000 }),
    );

    disparar('budget_events', { ...base, event_type: 'agent_paused' });
    expect(mocks.toast.error).toHaveBeenLastCalledWith(
      'Agentes pausados automaticamente',
      expect.objectContaining({ duration: 12000 }),
    );

    disparar('budget_events', { ...base, event_type: 'soft_warning' });
    expect(mocks.toast.warning).toHaveBeenLastCalledWith(
      'Aviso de orçamento',
      expect.objectContaining({ duration: 8000 }),
    );

    disparar('budget_events', { ...base, event_type: 'reset' });
    expect(mocks.toast.success).toHaveBeenLastCalledWith(
      'Orçamento reiniciado',
      expect.objectContaining({ duration: 5000 }),
    );
  });

  it('toast de playbook disparado mantem a acao Ver', () => {
    montar();
    disparar('incident_runs', { id: 'r1', triggered_by: 'schedule' });
    expect(mocks.toast).toHaveBeenCalledWith(
      '🚨 Playbook disparado',
      expect.objectContaining({
        description: 'Origem: schedule',
        action: expect.objectContaining({ label: 'Ver' }),
      }),
    );
  });

  it('desmontar remove o canal', () => {
    const { unmount } = montar();
    unmount();
    expect(mocks.removeChannel).toHaveBeenCalledTimes(1);
  });
});
