/**
 * Etapa 296 do `docs/qa/04-PLANO.md` (KEY-01).
 *
 * Contrato quebrado em silencio: `AppLayout` registrava `{ key: 'Backspace', alt: true }`,
 * mas a interface do hook nao tinha `alt` e a comparacao nunca lia `e.altKey`. O efeito
 * medido aqui e o sintoma do usuario: **Backspace nu navegava para tras** em qualquer
 * tela, e `g`/`a` nuas levavam para outra pagina sem modificador.
 *
 * O teste dispara eventos de teclado reais no window, que e exatamente o canal do hook.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useKeyboardShortcuts } from '@/hooks/use-keyboard-shortcuts';

const alvo = () => document.body;

function teclar(init: KeyboardEventInit, target: EventTarget = alvo()) {
  const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('atalhos globais honram os quatro modificadores (etapa 296)', () => {
  it('Backspace NU não navega mais para trás', () => {
    const voltar = vi.fn();
    renderHook(() =>
      useKeyboardShortcuts([
        { key: 'Backspace', alt: true, description: 'Voltar', handler: voltar },
      ]),
    );
    const e = teclar({ key: 'Backspace' });
    expect(voltar).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
  });

  it('Alt+Backspace navega (era o que o AppLayout queria dizer)', () => {
    const voltar = vi.fn();
    renderHook(() =>
      useKeyboardShortcuts([
        { key: 'Backspace', alt: true, description: 'Voltar', handler: voltar },
      ]),
    );
    teclar({ key: 'Backspace', altKey: true });
    expect(voltar).toHaveBeenCalledTimes(1);
  });

  it('o atalho sem alt declarado não dispara quando alt está pressionado', () => {
    const acao = vi.fn();
    renderHook(() => useKeyboardShortcuts([{ key: 'k', handler: acao, description: 'x' }]));
    teclar({ key: 'k', altKey: true });
    expect(acao).not.toHaveBeenCalled();
    teclar({ key: 'k' });
    expect(acao).toHaveBeenCalledTimes(1);
  });

  it.each(['INPUT', 'TEXTAREA', 'SELECT'])('tecla nua não dispara com foco em <%s>', (tag) => {
    const acao = vi.fn();
    renderHook(() => useKeyboardShortcuts([{ key: 'g', handler: acao, description: 'x' }]));
    const campo = document.createElement(
      tag === 'TEXTAREA' ? 'textarea' : tag.toLowerCase() === 'select' ? 'select' : 'input',
    );
    document.body.appendChild(campo);
    teclar({ key: 'g' }, campo);
    campo.remove();
    expect(acao).not.toHaveBeenCalled();
  });

  it('não dispara com o foco em role=textbox nem em contenteditable', () => {
    const acao = vi.fn();
    renderHook(() => useKeyboardShortcuts([{ key: 'g', handler: acao, description: 'x' }]));

    const caixa = document.createElement('div');
    caixa.setAttribute('role', 'textbox');
    document.body.appendChild(caixa);
    teclar({ key: 'g' }, caixa);

    const editavel = document.createElement('div');
    Object.defineProperty(editavel, 'isContentEditable', { value: true });
    document.body.appendChild(editavel);
    teclar({ key: 'g' }, editavel);

    caixa.remove();
    editavel.remove();
    expect(acao).not.toHaveBeenCalled();
  });

  it('não navega por baixo de um diálogo aberto', () => {
    const acao = vi.fn();
    renderHook(() => useKeyboardShortcuts([{ key: 'a', handler: acao, description: 'x' }]));
    const dialogo = document.createElement('div');
    dialogo.setAttribute('role', 'dialog');
    const dentro = document.createElement('span');
    dialogo.appendChild(dentro);
    document.body.appendChild(dialogo);
    teclar({ key: 'a' }, dentro);
    dialogo.remove();
    expect(acao).not.toHaveBeenCalled();
  });
});
