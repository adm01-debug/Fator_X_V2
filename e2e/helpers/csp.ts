/**
 * Violações de CSP vistas pelo navegador.
 *
 * O Chromium escreve "Content Security Policy" sem hífens ("... violates the following Content
 * Security Policy directive: ..."); procurar `Content-Security-Policy` ou `CSP` nunca casava, e o
 * teste passava com qualquer política quebrada. O evento `securitypolicyviolation` pega o mesmo
 * bloqueio sem depender do texto.
 */
import type { Page } from '@playwright/test';

/** Aceita a forma com hífen (Firefox). Aviso sobre a própria política não é violação. */
export const MENSAGEM_DE_CSP =
  /violates the following Content[- ]Security[- ]Policy directive|^Content-Security-Policy: .*blocked/i;

/** Chame ANTES do `goto`: devolve a lista viva, preenchida enquanto a página roda. */
export async function coletarViolacoesDeCsp(page: Page): Promise<string[]> {
  const violacoes: string[] = [];
  page.on('console', (msg) => {
    if (MENSAGEM_DE_CSP.test(msg.text())) violacoes.push(msg.text());
  });
  await page.exposeFunction('__registrarViolacaoDeCsp', (texto: string) => {
    violacoes.push(texto);
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      const registrar = (window as unknown as Record<string, (t: string) => void>)
        .__registrarViolacaoDeCsp;
      registrar(`${e.effectiveDirective} bloqueou ${e.blockedURI}`);
    });
  });
  return violacoes;
}
