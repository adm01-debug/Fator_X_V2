import { test, expect } from '../playwright-fixture';
import { coletarViolacoesDeCsp } from './helpers/csp';

test.describe('Agent Builder (unauthenticated)', () => {
  test('/agent-builder não existe: mostra o 404 e nenhuma tela de aplicação', async ({ page }) => {
    await page.goto('/agent-builder');
    // /agent-builder não existe: cai na rota coringa, que é pública e renderiza
    // "página não encontrada". Não há redirecionamento para /auth, então o teste
    // antigo esperava uma URL que nunca chega. A garantia real aqui é que a rota
    // não vaza tela de aplicação e a página responde.
    await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
    await expect(page).toHaveURL(/\/agent-builder$/);
    await expect(page.getByRole('navigation', { name: 'Menu principal' })).toHaveCount(0);
  });
});

test.describe('Landing Page', () => {
  test('renders the landing page', async ({ page }) => {
    // A raiz é o painel, atrás do login: sem sessão, a página de entrada é o formulário.
    await page.goto('/');
    await expect(page).toHaveTitle(/Fator X/);
    await expect(page.getByRole('heading', { name: 'Fator X' })).toBeVisible();
    await expect(page.getByLabel('E-mail')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Menu principal' })).toHaveCount(0);
  });

  test('has no CSP violation errors in console', async ({ page }) => {
    const cspErrors = await coletarViolacoesDeCsp(page);
    await page.goto('/');
    await expect(page.getByLabel('E-mail')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(cspErrors).toEqual([]);
  });
});

test.describe('Navigation', () => {
  test('404 page renders for unknown routes', async ({ page }) => {
    await page.goto('/this-page-does-not-exist');
    await expect(page.getByText(/404|não encontrada|not found/i).first()).toBeVisible();
  });
});

test.describe('Agents Page (unauthenticated)', () => {
  test('redirects unauthenticated users', async ({ page }) => {
    await page.goto('/agents');
    await page.waitForURL(/\/(auth)?$/);
    const url = page.url();
    expect(url.includes('/auth') || url.endsWith('/')).toBeTruthy();
  });
});
