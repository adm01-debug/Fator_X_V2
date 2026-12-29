import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import AgentDebuggerPage from '@/pages/AgentDebuggerPage';

const trace = (id: string, session_id: string | null, event: string) => ({
  id,
  agent_id: 'agente-1',
  session_id,
  level: 'info',
  event,
  input: null,
  output: null,
  metadata: null,
  latency_ms: null,
  tokens_used: null,
  cost_usd: null,
  created_at: '2026-01-01T00:00:00Z',
});

vi.mock('@/services/agentTracesService', () => ({
  listAgentTraces: () =>
    Promise.resolve({
      traces: [trace('2', 'sess-beta', 'evento_beta'), trace('1', 'sess-alfa', 'evento_alfa')],
      total: 2,
    }),
}));

describe('AgentDebuggerPage — filtro por Session ID', () => {
  it('mostra só as traces da sessão digitada e avisa quando nenhuma casa', async () => {
    render(
      <MemoryRouter>
        <AgentDebuggerPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/evento_alfa · passo 1/)).toBeInTheDocument();
    expect(screen.getByText(/evento_beta · passo 2/)).toBeInTheDocument();

    const campo = screen.getByLabelText('Session ID');
    await userEvent.type(campo, 'sess-beta');
    expect(screen.queryByText(/evento_alfa/)).not.toBeInTheDocument();
    expect(screen.getByText(/evento_beta · passo 1/)).toBeInTheDocument();
    expect(screen.getByText(/Passo 1 de 1/)).toBeInTheDocument();

    await userEvent.type(campo, '-nao-existe');
    expect(screen.getByText(/Nenhuma execução com esse Session ID/)).toBeInTheDocument();
    expect(screen.queryByText(/evento_beta/)).not.toBeInTheDocument();

    await userEvent.clear(campo);
    expect(screen.getByText(/evento_alfa · passo 1/)).toBeInTheDocument();
  });
});
