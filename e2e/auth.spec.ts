import { test, expect } from '../playwright-fixture';
import { expectNoA11yViolations } from './helpers/a11y';

test.describe('Auth Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/auth');
  });

  test('has no critical/serious a11y violations on initial render', async ({ page }, testInfo) => {
    await page.waitForLoadState('networkidle');
    await expectNoA11yViolations(page, testInfo);
  });

  test('renders login form with all required elements', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Fator X' })).toBeVisible();
    await expect(page.getByLabel('E-mail')).toBeVisible();
    await expect(page.getByLabel('Senha', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /entrar/i })).toBeVisible();
  });

  test('shows validation errors for empty fields', async ({ page }) => {
    await page.getByRole('button', { name: /entrar/i }).click();
    await expect(page.getByText('E-mail é obrigatório')).toBeVisible();
    await expect(page.getByText('Senha é obrigatória')).toBeVisible();
  });

  test('shows email validation error for invalid email', async ({ page }) => {
    await page.getByLabel('E-mail').fill('invalid-email');
    await page.getByLabel('Senha', { exact: true }).fill('password123');
    await page.getByRole('button', { name: /entrar/i }).click();
    await expect(page.getByText('E-mail inválido')).toBeVisible();
  });

  test('toggles between login and signup', async ({ page }) => {
    await expect(page.getByRole('button', { name: /entrar/i })).toBeVisible();
    await page.getByRole('button', { name: /criar conta/i }).click();
    await expect(page.getByRole('button', { name: /criar conta/i }).first()).toBeVisible();
    await expect(page.getByText('Já tem conta?')).toBeVisible();
  });

  test('shows password strength indicator on signup', async ({ page }) => {
    await page.getByRole('button', { name: /criar conta/i }).click();
    // Os quatro rótulos aparecem para qualquer senha; o que muda é o ícone de cada um
    // (Check = cumprida, X = falta). Só ele diz se a regra foi avaliada.
    const senha = page.getByLabel('Senha', { exact: true });
    const requisito = (rotulo: string, icone: 'check' | 'x') =>
      page
        .getByLabel('Requisitos de senha')
        .locator('span', { hasText: rotulo })
        .locator(`svg.lucide-${icone}`);

    await senha.fill('abc');
    await expect(requisito('Letra minúscula', 'check')).toBeVisible();
    for (const falta of ['Mínimo 8 caracteres', 'Letra maiúscula', 'Número']) {
      await expect(requisito(falta, 'x')).toBeVisible();
    }

    await senha.fill('Abc12345');
    for (const ok of ['Mínimo 8 caracteres', 'Letra maiúscula', 'Letra minúscula', 'Número']) {
      await expect(requisito(ok, 'check')).toBeVisible();
      await expect(requisito(ok, 'x')).toHaveCount(0);
    }
  });

  test('shows forgot password form', async ({ page }) => {
    await page.getByRole('button', { name: /esqueci minha senha/i }).click();
    await expect(page.getByText('Informe seu e-mail para recuperar o acesso')).toBeVisible();
    await expect(page.getByRole('button', { name: /enviar link de recuperação/i })).toBeVisible();
  });

  test('password visibility toggle works', async ({ page }) => {
    const passwordInput = page.getByLabel('Senha', { exact: true });
    await passwordInput.fill('mypassword');
    await expect(passwordInput).toHaveAttribute('type', 'password');
    await page.getByLabel('Mostrar senha').click();
    await expect(passwordInput).toHaveAttribute('type', 'text');
    await page.getByLabel('Ocultar senha').click();
    await expect(passwordInput).toHaveAttribute('type', 'password');
  });
});
