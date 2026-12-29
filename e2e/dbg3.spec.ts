import { test } from '@playwright/test';
import { readFileSync } from 'node:fs';
const ref = new URL((readFileSync('.env.local','utf8').split('\n').find((l)=>l.startsWith('VITE_SUPABASE_URL='))??'').split('=')[1].trim()).hostname.split('.')[0];
test('dbg3', async ({ page }) => {
  const sessao={access_token:'a.b.c',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,refresh_token:'r',
    user:{id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'layout-e2e@exemplo.local',
      email_confirmed_at:'2026-01-01T00:00:00Z',app_metadata:{provider:'email',providers:['email']},user_metadata:{role:'owner',full_name:'Teste de Layout'},
      created_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-01T00:00:00Z'}};
  await page.addInitScript(([k,s])=>localStorage.setItem(k,JSON.stringify(s)),[`sb-${ref}-auth-token`,sessao] as const);
  const lines=[{id:'x1',created_at:'2026-01-01T00:00:00Z',name:'N',status:'ok',workspace_id:'w'}];
  await page.route('**/rest/v1/**',(r)=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(lines),headers:{'content-range':'0-0/1'}}));
  await page.route('**/functions/v1/**',(r)=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
  await page.route('**/auth/v1/**',(r)=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(sessao.user)}));
  await page.route('**/realtime/v1/**',(r)=>r.abort());
  for (const t of ['/memory','/monitoring','/budgets','/deployments','/governance','/agents/new']) {
    await page.goto('http://127.0.0.1:8301'+t,{waitUntil:'networkidle'});
    await page.waitForTimeout(2500);
    const i = await page.evaluate(()=>({url:location.pathname,
      h1:[...document.querySelectorAll('h1')].map((e)=>`${getComputedStyle(e).fontSize}|${(e.textContent??'').slice(0,24)}|${e.className.toString().slice(0,40)}`)}));
    console.log('T',t,JSON.stringify(i));
  }
});
