import { test, expect } from '../playwright-fixture';

/**
 * Portão de autenticação das rotas, visto do navegador sem sessão.
 *
 * Este arquivo morava em `tests/e2e/`, fora do `testDir` do Playwright: nunca rodou.
 * As asserções são incondicionais de propósito — ler o `body` antes do redirect, ou
 * só conferir o formulário "se a URL for /auth", passaria com a rota aberta.
 */
test.describe('Rotas protegidas sem sessão', () => {
  test('a raiz carrega com o título do produto', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/Fator X/);
  });

  for (const rota of ['/security', '/agents']) {
    test(`${rota} leva ao login`, async ({ page }) => {
      await page.goto(rota);
      await expect(page).toHaveURL(/\/auth/);
      await expect(page.getByLabel('E-mail')).toBeVisible();
      await expect(page.getByText('Fortaleza de Segurança')).toHaveCount(0);
    });
  }
});
