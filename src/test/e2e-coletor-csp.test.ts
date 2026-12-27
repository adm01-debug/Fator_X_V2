/**
 * O filtro de violação de CSP dos e2e, contra o texto que os navegadores emitem. A suíte de
 * navegador só mostra que ele fica vazio; aqui se prova que ele não está vazio por não casar.
 */
import { describe, it, expect } from 'vitest';
import { MENSAGEM_DE_CSP } from '../../e2e/helpers/csp';

describe('e2e/helpers/csp — mensagem de violação', () => {
  it('reconhece as formas do Chromium (antiga e atual) e do Firefox', () => {
    for (const texto of [
      `Refused to load the script 'https://x.test/a.js' because it violates the following Content Security Policy directive: "script-src 'self'".`,
      `Loading the script 'https://x.test/a.js' violates the following Content Security Policy directive: "script-src 'self'". The action has been blocked.`,
      `Refused to frame 'https://x.test/' because it violates the following Content Security Policy directive: "frame-src 'self'".`,
      `Content-Security-Policy: The page’s settings blocked the loading of a resource at https://x.test/a.js`,
    ]) {
      expect(texto).toMatch(MENSAGEM_DE_CSP);
    }
  });

  it('não acusa erro de rede nem aviso sobre a própria política', () => {
    for (const texto of [
      'Failed to load resource: net::ERR_CONNECTION_REFUSED',
      `The Content Security Policy directive 'frame-ancestors' is ignored when delivered via a <meta> element.`,
    ]) {
      expect(texto).not.toMatch(MENSAGEM_DE_CSP);
    }
  });
});
