/**
 * QueryErrorState — a peça que faltava no design system interno.
 *
 * Etapa 223 do `docs/qa/04-PLANO.md` (achado UI-STATE-01, 59 telas sem estado de erro).
 *
 * O que estes casos travam, e por quê:
 *
 *  - `role="alert"`, não `role="status"`. O atalho tentador era dar a `EmptyState`
 *    uma prop `variant="error"`; `EmptyState.tsx:33` tem `role="status"`, o papel ARIA
 *    de informação neutra. Vazio e falha soariam iguais no leitor de tela e pareceriam
 *    iguais na tela — que é o defeito sendo corrigido.
 *  - A mensagem real do erro aparece. Um estado de erro que esconde a causa obriga o
 *    dono a abrir o console, e ele não é dev.
 *  - `onRetry` é opcional: nem toda consulta tem `refetch` à mão. Sem ele, nenhum botão.
 *  - A API é fechada: `error`, `onRetry`, `title`, `variant`. Toda prop extra aqui
 *    multiplica por 56 a decisão de quem executa as etapas 224–237.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryErrorState } from '@/components/shared/QueryErrorState';

describe('QueryErrorState', () => {
  it('anuncia como alerta, não como status neutro', () => {
    render(<QueryErrorState error={new Error('permission denied')} />);
    const alerta = screen.getByRole('alert');
    expect(alerta).toBeTruthy();
    // A prova de que não é o papel de EmptyState:
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('mostra a mensagem real do erro', () => {
    render(<QueryErrorState error={new Error('permission denied for table agents')} />);
    expect(screen.getByText(/permission denied for table agents/)).toBeTruthy();
  });

  it('usa o título padrão e aceita um título próprio', () => {
    const { unmount } = render(<QueryErrorState error={new Error('x')} />);
    expect(screen.getByText('Não foi possível carregar')).toBeTruthy();
    unmount();

    render(
      <QueryErrorState error={new Error('x')} title="Não foi possível carregar as métricas" />,
    );
    expect(screen.getByText('Não foi possível carregar as métricas')).toBeTruthy();
  });

  it('não quebra com erro que não é Error', () => {
    // `useQuery` tipa `error` como `unknown`: pode vir string, objeto do PostgREST, null.
    for (const naoErro of ['falhou', { code: '42501' }, null, undefined, 42]) {
      const { unmount } = render(<QueryErrorState error={naoErro} />);
      expect(screen.getByText(/Erro desconhecido/)).toBeTruthy();
      unmount();
    }
  });

  it('só mostra o botão quando há onRetry, e chama o onRetry', async () => {
    const { unmount } = render(<QueryErrorState error={new Error('x')} />);
    expect(screen.queryByRole('button', { name: /tentar de novo/i })).toBeNull();
    unmount();

    const tentarDeNovo = vi.fn();
    render(<QueryErrorState error={new Error('x')} onRetry={tentarDeNovo} />);
    const botao = screen.getByRole('button', { name: /tentar de novo/i });
    botao.click();
    expect(tentarDeNovo).toHaveBeenCalledTimes(1);
  });

  it('as duas variantes renderizam o alerta e a mensagem', () => {
    for (const variant of ['inline', 'block'] as const) {
      const { unmount } = render(
        <QueryErrorState error={new Error('RLS negada')} variant={variant} />,
      );
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(screen.getByText(/RLS negada/)).toBeTruthy();
      unmount();
    }
  });
});
