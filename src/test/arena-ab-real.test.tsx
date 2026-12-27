import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 135 do `docs/qa/04-PLANO.md` (achado UI-MOCK-01).
 *
 * A "Arena de Teste A/B" rodava 5 perguntas com `setTimeout(800)`, sorteava
 * `quality`/`speed`/`adherence` com `Math.random()`, declarava vencedor e placar
 * de vitórias — sem nenhuma chamada de LLM.
 */
const invoke = vi.fn();
const navigate = vi.fn();

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));

const { PromptABTestDialog } = await import(
  '@/components/agent-builder/modules/PromptABTestDialog'
);

const dialog = (open = true) => (
  <PromptABTestDialog
    open={open}
    onOpenChange={vi.fn()}
    versionA={{ version: 1, content: 'Prompt A' }}
    versionB={{ version: 2, content: 'Prompt B' }}
    model="gpt-4o-mini"
  />
);

beforeEach(() => {
  invoke.mockReset();
  navigate.mockReset();
});

describe('PromptABTestDialog chama o modelo', () => {
  it('envia cada pergunta para as duas versões e mostra a resposta real', async () => {
    invoke.mockImplementation(async (_fn: string, opts: { body: { system_prompt: string } }) => ({
      data: { response: `resposta de ${opts.body.system_prompt}`, latency_ms: 12 },
      error: null,
    }));

    render(dialog());
    await userEvent.click(screen.getByRole('button', { name: /Executar comparação/i }));

    await waitFor(() => expect(screen.getAllByText(/resposta de Prompt A/).length).toBe(5));

    // 5 perguntas x 2 versões, todas via edge quick-agent-test.
    expect(invoke).toHaveBeenCalledTimes(10);
    expect(invoke.mock.calls.every(([fn]) => fn === 'quick-agent-test')).toBe(true);
    expect(screen.getAllByText(/resposta de Prompt B/).length).toBe(5);
    // Nenhuma métrica inventada na tela.
    expect(screen.queryByText(/Qualidade/i)).toBeNull();
    expect(screen.queryByText(/Aderência/i)).toBeNull();
    expect(screen.queryByText(/vitórias/i)).toBeNull();
  });

  it('mostra o erro da edge em vez de uma resposta de mentira', async () => {
    invoke.mockResolvedValue({ data: { error: 'modelo indisponível' }, error: null });

    render(dialog());
    await userEvent.click(screen.getByRole('button', { name: /Executar comparação/i }));

    await waitFor(() => expect(screen.getAllByText('modelo indisponível').length).toBe(10));
  });

  it('edge fora do 2xx: o client entrega data nula e o erro, e nada vira resposta', async () => {
    // É o envelope real do functions-js para status de erro; o de cima só existe com 200.
    invoke.mockResolvedValue({
      data: null,
      error: new Error('Edge Function returned a non-2xx status code'),
    });

    render(dialog());
    await userEvent.click(screen.getByRole('button', { name: /Executar comparação/i }));

    await waitFor(() => expect(screen.getAllByText(/non-2xx status code/).length).toBe(10));
    expect(screen.queryByText(/Resposta inválida do gateway/)).toBeNull();
  });

  it('não tem Math.random nem setTimeout no código-fonte', () => {
    const src = readFileSync(
      resolve(__dirname, '../components/agent-builder/modules/PromptABTestDialog.tsx'),
      'utf8',
    );
    const codigo = src.split('\n').filter((l) => !l.trim().startsWith('*')).join('\n');
    expect(codigo).not.toMatch(/Math\.random/);
    expect(codigo).not.toMatch(/setTimeout/);
  });
});
