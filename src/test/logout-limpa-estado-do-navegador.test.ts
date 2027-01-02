/** O proximo usuario da mesma maquina nao pode herdar rascunhos, historicos nem a selecao de workspace. */
import { beforeEach, describe, expect, it } from 'vitest';
import { CHAVES_DO_USUARIO, limparEstadoDoNavegador } from '@/lib/limparEstadoDoNavegador';

describe('limparEstadoDoNavegador', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('apaga as chaves do usuario e o sessionStorage inteiro', () => {
    for (const chave of CHAVES_DO_USUARIO) window.localStorage.setItem(chave, 'x');
    window.localStorage.setItem('nexus.savedTestRuns.v1.abc', 'x');
    window.sessionStorage.setItem('senha-e2ee', 'x');

    limparEstadoDoNavegador();

    for (const chave of CHAVES_DO_USUARIO) expect(window.localStorage.getItem(chave)).toBeNull();
    expect(window.localStorage.getItem('nexus.savedTestRuns.v1.abc')).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
  });

  it('preserva preferencia de interface (tema e idioma)', () => {
    window.localStorage.setItem('theme', 'dark');
    window.localStorage.setItem('i18nextLng', 'pt-BR');

    limparEstadoDoNavegador();

    expect(window.localStorage.getItem('theme')).toBe('dark');
    expect(window.localStorage.getItem('i18nextLng')).toBe('pt-BR');
  });
});