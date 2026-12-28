import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 136 do `docs/qa/04-PLANO.md` (achado UI-MOCK-01).
 *
 * `ToolSuggestions` esperava 1500 ms e devolvia três ferramentas fixas com
 * `reason` que fingia ser derivado da missão. O botão dizia "Sugerir ferramentas
 * com IA" e nenhuma IA era chamada.
 */
const invoke = vi.fn();

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { ToolSuggestions } = await import('@/components/agent-builder/modules/ToolSuggestions');

const SUGESTAO = {
  name: 'Integração Slack',
  description: 'Envia alertas para canais do Slack.',
  category: 'action',
  reason: 'A missão cita avisar o time quando o estoque zerar.',
};

beforeEach(() => invoke.mockReset());

describe('ToolSuggestions consulta a IA de verdade', () => {
  it('mostra só o que a edge devolveu e informa as ferramentas existentes', async () => {
    invoke.mockResolvedValue({ data: { tools: [SUGESTAO] }, error: null });
    render(
      <ToolSuggestions
        mission="Avisar o time quando o estoque zerar"
        existingToolNames={['Consulta SQL']}
        onAdd={vi.fn()}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: /sugerir ferramentas com ia/i }));

    await waitFor(() => expect(screen.getByText('Integração Slack')).toBeInTheDocument());
    expect(invoke).toHaveBeenCalledWith('skill-classify-llm', {
      body: {
        mode: 'tool_suggestion',
        mission: 'Avisar o time quando o estoque zerar',
        existing_tools: ['Consulta SQL'],
      },
    });
    expect(screen.getByText(SUGESTAO.reason)).toBeInTheDocument();
  });

  it('lista vazia é resposta legítima, não vira ferramenta inventada', async () => {
    invoke.mockResolvedValue({ data: { tools: [] }, error: null });
    render(<ToolSuggestions mission="Missão qualquer" onAdd={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: /sugerir ferramentas com ia/i }));

    await waitFor(() =>
      expect(screen.getByText(/não encontrou ferramenta defensável/i)).toBeInTheDocument(),
    );
    expect(screen.queryByText('Consulta SQL Avançada')).not.toBeInTheDocument();
  });

  it('falha da edge aparece na tela em vez de sumir', async () => {
    invoke.mockResolvedValue({ data: null, error: { message: 'Créditos de IA esgotados.' } });
    render(<ToolSuggestions mission="Missão qualquer" onAdd={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: /sugerir ferramentas com ia/i }));

    await waitFor(() => expect(screen.getByText(/Créditos de IA esgotados/)).toBeInTheDocument());
  });
});

describe('o componente não guarda sugestão fixa', () => {
  it('não há mais mock nem setTimeout no arquivo', () => {
    const src = readFileSync(
      resolve(__dirname, '../components/agent-builder/modules/ToolSuggestions.tsx'),
      'utf8',
    );
    expect(src, 'mockSuggestions voltou ao arquivo').not.toMatch(/mockSuggestions/);
    expect(src, "a espera artificial voltou").not.toMatch(/setTimeout\(/);
  });
});
