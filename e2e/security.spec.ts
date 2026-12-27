import { test, expect } from '../playwright-fixture';
import { coletarViolacoesDeCsp } from './helpers/csp';

/**
 * Etapa 048 do docs/qa/04-PLANO.md.
 *
 * A versao anterior destes testes afirmava que a META TAG existia no arquivo
 * (`page.locator('meta[http-equiv=...]')` + `getAttribute('content')`). Nenhum deles
 * chamava `response.headers()`. Por isso o CI ficou verde com clickjacking aberto: o
 * navegador ignora `X-Frame-Options`, `X-Content-Type-Options` e `Permissions-Policy`
 * em meta, e o teste nao media o efeito — media a intencao declarada.
 *
 * Agora a assercao vem do cabecalho que o navegador recebeu. Os cabecalhos sao
 * servidos por `SECURITY_HEADERS` em `vite.config.ts` (dev e preview) e por
 * `vercel.json` em producao, com o mesmo conteudo.
 */
test.describe('Cabeçalhos de segurança (em vigor, não declarados)', () => {
  test('X-Frame-Options vem como cabeçalho HTTP', async ({ page }) => {
    const response = await page.goto('/');
    expect(response).not.toBeNull();
    const headers = response!.headers();
    expect(headers['x-frame-options']).toBe('DENY');
  });

  test('X-Content-Type-Options vem como cabeçalho HTTP', async ({ page }) => {
    const response = await page.goto('/');
    const headers = response!.headers();
    expect(headers['x-content-type-options']).toBe('nosniff');
  });

  test('Permissions-Policy vem como cabeçalho HTTP', async ({ page }) => {
    const response = await page.goto('/');
    const headers = response!.headers();
    expect(headers['permissions-policy']).toContain('camera=()');
    expect(headers['permissions-policy']).toContain('microphone=(self)');
  });

  test('Referrer-Policy vem como cabeçalho HTTP', async ({ page }) => {
    const response = await page.goto('/');
    const headers = response!.headers();
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  });

  test('CSP vem como cabeçalho e traz frame-ancestors', async ({ page }) => {
    const response = await page.goto('/');
    const csp = response!.headers()['content-security-policy'];
    expect(csp).toBeTruthy();
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    // frame-ancestors e a diretiva que substitui o X-Frame-Options, e a que nao
    // funciona em meta: se ela voltar a faltar, este teste reprova.
    expect(csp).toContain("frame-ancestors 'none'");
  });

  test('a CSP em meta continua presente para o HTML antigo servido em produção', async ({
    page,
  }) => {
    // Producao pode servir um build anterior, que nao tem o cabecalho novo. A meta e a
    // unica CSP que aquele HTML carrega, por isso ela permanece no index.html.
    await page.goto('/');
    const cspMeta = page.locator('meta[http-equiv="Content-Security-Policy"]');
    await expect(cspMeta).toHaveCount(1);
    const content = await cspMeta.getAttribute('content');
    expect(content).toContain("default-src 'self'");
  });

  test('as metas inertes não voltaram ao index.html', async ({ page }) => {
    // Guard contra regressao: enquanto estas metas existirem, qualquer leitor conclui
    // que a protecao esta la, e ela nao esta (o navegador as ignora).
    await page.goto('/');
    await expect(page.locator('meta[http-equiv="X-Frame-Options"]')).toHaveCount(0);
    await expect(page.locator('meta[http-equiv="X-Content-Type-Options"]')).toHaveCount(0);
    await expect(page.locator('meta[http-equiv="Permissions-Policy"]')).toHaveCount(0);
  });

  test('nenhuma violação de CSP no carregamento inicial', async ({ page }) => {
    const violations = await coletarViolacoesDeCsp(page);
    await page.goto('/');
    await expect(page.getByLabel('E-mail')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(violations).toEqual([]);
  });

  test('o coletor enxerga uma violação de verdade (senão o caso acima não prova nada)', async ({
    page,
  }) => {
    const violations = await coletarViolacoesDeCsp(page);
    await page.goto('/');
    // frame-src não libera example.com: o navegador bloqueia antes de sair para a rede.
    await page.evaluate(() => {
      const quadro = document.createElement('iframe');
      quadro.src = 'https://example.com/';
      document.body.append(quadro);
    });
    await expect.poll(() => violations.join('\n')).toMatch(/frame-src/);
  });
});
