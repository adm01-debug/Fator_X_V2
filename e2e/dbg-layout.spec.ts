import { test } from '@playwright/test';

const CHAVE = 'sb-placeholder-auth-token';
const agora = Math.floor(Date.now() / 1000);
const SESSAO = {
  access_token: 'fake.jwt.token',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: agora + 3600,
  refresh_token: 'fake-refresh',
  user: {
    id: '00000000-0000-4000-8000-000000000001',
    aud: 'authenticated',
    role: 'authenticated',
    email: 'e2e@e2e-tests.invalid',
    email_confirmed_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {},
  },
};

test('diagnostico', async ({ page }) => {
  page.on('console', (m) => console.log('CONSOLE', m.type(), m.text().slice(0, 200)));
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 300)));
  page.on('requestfailed', (r) => console.log('FAILED', r.url().slice(0, 120), r.failure()?.errorText));

  await page.addInitScript(([chave, sessao]) => {
    window.localStorage.setItem(chave, JSON.stringify(sessao));
  }, [CHAVE, SESSAO] as const);

  await page.route('**/rest/v1/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: { 'content-range': '0-0/0' } }),
  );
  await page.route('**/functions/v1/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
  await page.route('**/auth/v1/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSAO.user) }));
  await page.route('**/realtime/v1/**', (r) => r.abort());

  const resp = await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  console.log('STATUS', resp?.status());
  await page.waitForTimeout(6000);
  console.log('URL', page.url());
  console.log('LS', await page.evaluate(() => JSON.stringify(Object.keys(localStorage))));
  console.log('TITULO', (await page.title()).slice(0, 100));
  console.log('H1', await page.evaluate(() => [...document.querySelectorAll('h1')].map((e) => e.textContent?.slice(0, 60))));
  console.log('BODY', (await page.evaluate(() => document.body.innerText)).slice(0, 300).replace(/\n/g, ' | '));
});
