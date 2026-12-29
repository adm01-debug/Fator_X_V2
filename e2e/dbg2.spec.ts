import { test, expect } from '@playwright/test';
test('stacks', async ({ page }) => {
  const erros: string[] = [];
  page.on('pageerror', (e) => erros.push((e.stack ?? e.message).split('\n').slice(0, 6).join('\n')));
  for (const t of ['/memory', '/monitoring', '/deployments', '/budgets', '/governance']) {
    erros.length = 0;
    await page.goto('http://127.0.0.1:8301' + t, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    console.log('###', t, '\n' + erros.slice(0, 1).join('\n'));
  }
  expect(1).toBe(1);
});
