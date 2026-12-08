import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { JanelaAviso } from '@/components/shared/JanelaAviso';

describe('JanelaAviso', () => {
  it('nao renderiza nada quando a janela cobre o total', () => {
    const { container } = render(
      <JanelaAviso carregados={50} total={50} passo={50} onMais={() => {}}>
        Mostrando as 50 de 50.
      </JanelaAviso>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('avisa o escopo da janela e deixa ampliar', () => {
    const onMais = vi.fn();
    render(
      <JanelaAviso carregados={50} total={431} passo={50} onMais={onMais}>
        Mostrando as 50 execucoes mais recentes de 431.
      </JanelaAviso>,
    );
    expect(screen.getByText(/Mostrando as 50 execucoes mais recentes de 431/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Carregar mais 50/ }));
    expect(onMais).toHaveBeenCalledTimes(1);
  });

  it('bloqueia o botao enquanto a proxima janela carrega', () => {
    render(
      <JanelaAviso carregados={500} total={900} passo={500} onMais={() => {}} loading>
        A lista vem dos 500 snapshots mais recentes de 900.
      </JanelaAviso>,
    );
    expect(screen.getByRole('button', { name: /Carregar mais 500/ })).toBeDisabled();
  });
});
