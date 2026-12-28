import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const resumo = vi.hoisted(() => vi.fn());
vi.mock('@/lib/slo/sloService', () => ({ fetchToolFailureSummary: resumo }));

import SloToolFailuresPanel from '@/components/slo/SloToolFailuresPanel';

const abrir = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SloToolFailuresPanel windowHours={24} />
    </QueryClientProvider>,
  );

describe('falhas por ferramenta no SLO', () => {
  beforeEach(() => resumo.mockReset());

  it('lista só as ferramentas que falharam', async () => {
    resumo.mockResolvedValue({
      disponivel: true,
      chamadas: 10,
      falhas: 2,
      taxa_erro_pct: 20,
      por_ferramenta: [
        { tool_name: 'busca_web', chamadas: 4, falhas: 2 },
        { tool_name: 'calculadora', chamadas: 6, falhas: 0 },
      ],
    });
    abrir();
    expect(await screen.findByText('busca_web')).toBeInTheDocument();
    expect(screen.queryByText('calculadora')).not.toBeInTheDocument();
    expect(screen.getByText('2/10 (20%)')).toBeInTheDocument();
  });

  it('sem chamada no período, diz isso em vez de mostrar zero falhas', async () => {
    resumo.mockResolvedValue({ disponivel: false, chamadas: 0, falhas: 0, por_ferramenta: [] });
    abrir();
    expect(await screen.findByText(/nenhuma ferramenta foi chamada/i)).toBeInTheDocument();
  });
});
