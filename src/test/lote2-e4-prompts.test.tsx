/** Engine de Prompts: as abas Testes e Otimização rodam de verdade (D1-K07). */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PromptOptimizer, PromptSandbox } from '@/components/prompts/PromptLab';
import { lerAnalise } from '@/lib/agente/analiseDoPrompt';

const h = vi.hoisted(() => ({
  invoke: vi.fn(),
  gateway: vi.fn(),
  criar: vi.fn(),
  versoes: [] as unknown[],
}));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke: h.invoke } },
}));
vi.mock('@/services/llmGatewayService', () => ({ invokeLLMGateway: h.gateway }));
vi.mock('@/services/promptVersionService', () => ({
  createPromptVersion: h.criar,
  listPromptVersions: async () => ({ data: h.versoes, total: h.versoes.length }),
}));
// O Select do Radix não abre no jsdom; aqui importa a escolha, não o menu.
vi.mock('@/components/ui/select', () => ({
  Select: ({ onValueChange }: { onValueChange: (v: string) => void }) => (
    <button onClick={() => onValueChange('a1')}>escolher Ana</button>
  ),
  SelectTrigger: () => null,
  SelectContent: () => null,
  SelectItem: () => null,
  SelectValue: () => null,
}));

const abrir = (el: ReactElement) => {
  render(
    <MemoryRouter>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        {el}
      </QueryClientProvider>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByText('escolher Ana'));
};
const clicar = async (nome: RegExp) => {
  const botao = screen.getByRole('button', { name: nome });
  await waitFor(() => expect(botao).toBeEnabled());
  fireEvent.click(botao);
};
const agentes = [{ id: 'a1', name: 'Ana' }];

beforeEach(() => {
  vi.clearAllMocks();
  h.versoes = [
    { version: 7, content: 'Rascunho novo', is_active: false },
    { version: 6, content: 'Você é a Ana, vendedora.', is_active: true },
  ];
});

describe('Testes', () => {
  it('roda o prompt em uso contra cada mensagem e mostra a resposta ou a recusa', async () => {
    h.invoke
      .mockResolvedValueOnce({ data: { response: 'Sete dias.', latency_ms: 90 }, error: null })
      .mockResolvedValueOnce({ data: { error: 'Orçamento do workspace esgotado' }, error: null });
    abrir(<PromptSandbox agents={agentes} />);
    fireEvent.change(screen.getByLabelText(/Mensagens de teste/), {
      target: { value: 'Qual o prazo?\n\nE o preço?' },
    });
    await clicar(/Rodar testes/);
    expect(await screen.findByText('Sete dias.')).toBeInTheDocument();
    expect(screen.getByText(/custo não medido/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Orçamento do workspace esgotado');
    expect(h.invoke).toHaveBeenCalledTimes(2);
    expect(h.invoke.mock.calls[0][1].body).toMatchObject({
      system_prompt: 'Você é a Ana, vendedora.',
      user_message: 'Qual o prazo?',
    });
  });
});

describe('Otimização', () => {
  it('mostra a sugestão e só grava quando a pessoa manda, como a versão seguinte', async () => {
    h.gateway.mockResolvedValue({
      content: 'Segue: {"problemas":["falta o tom"],"prompt":"Você é a Ana. Seja breve."}',
    });
    abrir(<PromptOptimizer agents={agentes} />);
    await clicar(/Analisar prompt/);
    expect(await screen.findByText('falta o tom')).toBeInTheDocument();
    expect(h.criar).not.toHaveBeenCalled();
    await clicar(/Salvar como nova versão/);
    await waitFor(() => expect(h.criar).toHaveBeenCalledTimes(1));
    expect(h.criar.mock.calls[0][0]).toMatchObject({
      agentId: 'a1',
      content: 'Você é a Ana. Seja breve.',
      nextVersion: 8,
    });
  });

  it.each(['não sei', '{"problemas":["x"]}'])('resposta sem versão é erro: %s', (texto) => {
    expect(() => lerAnalise(texto)).toThrow('não devolveu');
  });
});
