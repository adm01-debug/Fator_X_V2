import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SkillPromptSimulator } from '@/components/skills/SkillPromptSimulator';

const fetchAgentOptions = vi.fn();

vi.mock('@/services/agentPromptSimulationService', () => ({
  fetchAgentOptions: () => fetchAgentOptions(),
  fetchAgentPromptContext: vi.fn(),
}));
vi.mock('@/lib/auditService', () => ({ audit: { promptEvidenceExported: vi.fn() } }));

function montar() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SkillPromptSimulator />
    </QueryClientProvider>,
  );
}

describe('SkillPromptSimulator — falha de consulta não vira lista vazia', () => {
  beforeEach(() => {
    // Com chaves: o que o beforeEach devolve é chamado como limpeza pelo vitest.
    fetchAgentOptions.mockReset();
  });

  it('mostra o erro quando a lista de agentes falha', async () => {
    fetchAgentOptions.mockRejectedValue(new Error('permissão negada'));
    montar();
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Não foi possível carregar os agentes: permissão negada');
    expect(screen.getByRole('button', { name: /tentar de novo/i })).toBeInTheDocument();
  });

  it('sem falha não mostra alerta', async () => {
    fetchAgentOptions.mockResolvedValue([]);
    montar();
    expect(await screen.findByText('Selecione um agente')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
