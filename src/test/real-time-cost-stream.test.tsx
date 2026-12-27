/**
 * RealTimeCostStream tests (T20.3)
 *
 * Mocks the supabase client so realtime never actually runs, then verifies:
 *  - initial render (waiting state)
 *  - pause/resume toggle
 *  - clear button disabled when empty
 *  - connection state badge transitions
 *  - totals, per-type aggregation, pause and event cap over injected INSERTs
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';

type Insert = { new?: Record<string, unknown> };

const { captura } = vi.hoisted(() => ({
  captura: {
    status: null as ((status: string) => void) | null,
    insert: null as ((payload: Insert) => void) | null,
    alvo: null as Record<string, unknown> | null,
    removido: 0,
  },
}));

// O componente assina pelo client EXTERNO; mockar o de auth deixava o canal real no ar.
vi.mock('@/integrations/supabase/externalClient', () => {
  const channel = {
    on: vi.fn((_tipo: string, alvo: Record<string, unknown>, cb: (payload: Insert) => void) => {
      captura.alvo = alvo;
      captura.insert = cb;
      return channel;
    }),
    subscribe: vi.fn((cb: (status: string) => void) => {
      captura.status = cb;
      return channel;
    }),
  };
  return {
    supabaseExternal: {
      channel: vi.fn(() => channel),
      removeChannel: vi.fn(() => {
        captura.removido += 1;
      }),
    },
  };
});

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { RealTimeCostStream } from '@/components/billing/RealTimeCostStream';

const inserir = (linha: Record<string, unknown>) => act(() => captura.insert?.({ new: linha }));

/** Valor do cartão de total cujo rótulo é `rotulo`. */
function total(rotulo: RegExp) {
  const cartao = screen.getByText(rotulo, { selector: 'span' }).closest('.nexus-card') as HTMLElement;
  return cartao.querySelector('p')?.textContent;
}

beforeEach(() => {
  captura.status = null;
  captura.insert = null;
  captura.alvo = null;
  captura.removido = 0;
});

describe('RealTimeCostStream', () => {
  it('renders header, totals and waiting state on mount', () => {
    render(<RealTimeCostStream />);
    expect(screen.getByText(/Stream em tempo real/i)).toBeInTheDocument();
    expect(screen.getByText(/Custo \(sessão\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Aguardando eventos de uso/i)).toBeInTheDocument();
    expect(captura.alvo).toEqual({ event: 'INSERT', schema: 'public', table: 'usage_records' });
  });

  it('starts with CONECTANDO badge before subscribe callback fires', () => {
    render(<RealTimeCostStream />);
    expect(screen.getByText('CONECTANDO')).toBeInTheDocument();
    act(() => captura.status?.('SUBSCRIBED'));
    expect(screen.getByText('AO VIVO')).toBeInTheDocument();
    act(() => captura.status?.('CHANNEL_ERROR'));
    expect(screen.getByText('CONECTANDO')).toBeInTheDocument();
  });

  it('pause button toggles label between Pausar and Retomar', () => {
    render(<RealTimeCostStream />);
    const pauseBtn = screen.getByRole('button', { name: /Pausar/i });
    fireEvent.click(pauseBtn);
    expect(screen.getByRole('button', { name: /Retomar/i })).toBeInTheDocument();
    expect(screen.getByText('PAUSADO')).toBeInTheDocument();
  });

  it('clear button is disabled when there are no events', () => {
    render(<RealTimeCostStream />);
    const clearBtn = screen.getByRole('button', { name: /Limpar/i });
    expect(clearBtn).toBeDisabled();
  });

  it('shows zero totals on empty state', () => {
    render(<RealTimeCostStream />);
    // Cost label
    expect(screen.getByText('$0.0000')).toBeInTheDocument();
    // The "Eventos" + "Tokens" cards both show 0
    const zeros = screen.getAllByText('0');
    expect(zeros.length).toBeGreaterThanOrEqual(2);
  });

  it('soma custo, tokens e eventos e agrupa o custo por tipo', () => {
    render(<RealTimeCostStream />);
    inserir({ id: '1', record_type: 'llm', tokens: 100, cost_usd: 0.25, model: 'gpt-4o' });
    inserir({ id: '2', record_type: 'llm', tokens: 40, cost_usd: 0.5 });
    inserir({ id: '3', record_type: 'embedding', tokens: 7, cost_usd: '0.01' });

    expect(total(/Custo \(sessão\)/i)).toBe('$0.7600');
    expect(total(/^Tokens$/)).toBe('147');
    expect(total(/^Eventos$/)).toBe('3');

    const porTipo = within(screen.getByText('Por tipo').closest('.nexus-card') as HTMLElement);
    expect(porTipo.getByText('$0.7500').parentElement).toHaveTextContent('llm·$0.7500(2)');
    expect(porTipo.getByText('$0.0100').parentElement).toHaveTextContent('embedding·$0.0100(1)');
  });

  it('pausado não acumula; retomado volta a somar; limpar zera', () => {
    render(<RealTimeCostStream />);
    inserir({ id: '1', tokens: 1, cost_usd: 1 });
    fireEvent.click(screen.getByRole('button', { name: /Pausar/i }));
    inserir({ id: '2', tokens: 1, cost_usd: 1 });
    expect(total(/Custo \(sessão\)/i)).toBe('$1.0000');

    fireEvent.click(screen.getByRole('button', { name: /Retomar/i }));
    inserir({ id: '3', tokens: 1, cost_usd: 1 });
    expect(total(/Custo \(sessão\)/i)).toBe('$2.0000');

    fireEvent.click(screen.getByRole('button', { name: /Limpar/i }));
    expect(total(/Custo \(sessão\)/i)).toBe('$0.0000');
    expect(screen.getByText(/Aguardando eventos de uso/i)).toBeInTheDocument();
  });

  it('a lista guarda no máximo 50 eventos, com o mais novo no topo', () => {
    render(<RealTimeCostStream />);
    act(() => {
      for (let i = 1; i <= 53; i += 1) {
        captura.insert?.({ new: { id: String(i), tokens: i, cost_usd: 0, model: `m${i}` } });
      }
    });
    const linhas = screen.getAllByRole('row').slice(1);
    expect(linhas).toHaveLength(50);
    expect(linhas[0]).toHaveTextContent('m53');
    expect(linhas[49]).toHaveTextContent('m4');
  });

  it('desmontar solta o canal', () => {
    const { unmount } = render(<RealTimeCostStream />);
    unmount();
    expect(captura.removido).toBe(1);
  });
});
