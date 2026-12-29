import { test, expect } from '@playwright/test';
const alvos = ['/memory', '/monitoring', '/deployments', '/budgets', '/governance'];
test('dbg', async ({ page }) => {
  for (const t of alvos) {
    const reqs: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') reqs.push('ERR ' + m.text().slice(0, 160)); });
    page.on('request', (r) => { if (r.url().includes('rest/v1')) reqs.push('REQ ' + r.url().split('rest/v1')[1].slice(0, 90)); });
    await page.goto('http://127.0.0.1:8301' + t, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    const info = await page.evaluate(() => ({
      h: document.querySelectorAll('h1').length,
      txt: document.body.innerText.slice(0, 120).replace(/\n/g, ' | '),
    }));
    console.log('TELA', t, JSON.stringify(info));
    console.log('  REQS', JSON.stringify(reqs.slice(-14), null, 0));
  }
  expect(1).toBe(1);
});
