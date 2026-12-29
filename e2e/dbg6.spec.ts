import { test } from '@playwright/test';
import { readFileSync } from 'node:fs';
const ref = new URL((readFileSync('.env.local','utf8').split('\n').find((l)=>l.startsWith('VITE_SUPABASE_URL='))??'').split('=')[1].trim()).hostname.split('.')[0];
test('dbg6', async ({ page }) => {
  const sessao={access_token:'a.b.c',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,refresh_token:'r',
    user:{id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'layout-e2e@exemplo.local',
      email_confirmed_at:'2026-01-01T00:00:00Z',app_metadata:{provider:'email',providers:['email']},user_metadata:{role:'owner',full_name:'T'},
      created_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-01T00:00:00Z'}};
  await page.addInitScript(([k,s])=>localStorage.setItem(k,JSON.stringify(s)),[`sb-${ref}-auth-token`,sessao] as const);
  const P=['agents.create','agents.read','agents.update','agents.delete','agents.deploy','agents.test','workflows.create','workflows.read','workflows.update','workflows.delete','workflows.execute','knowledge.read','knowledge.write','knowledge.delete','knowledge.manage','oracle.query','oracle.configure','oracle.history','oracle.write','datahub.read','datahub.write','datahub.connections','team.read','team.invite','team.remove','team.roles','settings.read','settings.write','settings.api_keys','settings.billing','monitoring.read','monitoring.traces','monitoring.audit','tools.read','tools.write','integrations.read','integrations.write','security.read','security.write','compliance.read','compliance.manage','governance.write','code.execute','payouts.manage'];
  await page.route('**/rest/v1/**',(r)=>{
    const u=r.request().url(); const tb=new URL(u).pathname.split('/').pop()??'';
    let body:unknown='[]';
    if(tb==='workspace_members') body=[{workspace_id:'w1'}];
    else if(tb==='user_roles') body=[{role_key:'workspace_admin',workspace_id:'w1'}];
    else if(tb==='roles') body=[{id:'r1',key:'workspace_admin'}];
    else if(tb==='role_permissions') body=P.map((_,i)=>({permission_id:'p'+i}));
    else if(tb==='permissions') body=P.map(k=>({key:k}));
    return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body),headers:{'content-range':'0-0/1'}});
  });
  await page.route('**/functions/v1/**',(r)=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
  await page.route('**/auth/v1/**',(r)=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(sessao.user)}));
  await page.route('**/realtime/v1/**',(r)=>r.abort());
  await page.goto('http://127.0.0.1:8301/',{waitUntil:'networkidle'});
  await page.waitForTimeout(3000);
  const r = await page.evaluate(()=>{
    const alvo=[...document.querySelectorAll('*')].filter((e)=>!e.children.length).find((e)=>(e.textContent??'').trim()==='Novo Agente')?.parentElement;
    if(!alvo) return 'nao achou';
    const linha:string[]=[];
    let e:Element|null=alvo;
    for(let i=0;i<9&&e;i++){
      const cs=getComputedStyle(e);
      linha.push(`${i} ${e.tagName}.${e.className.toString().slice(0,45)} | color=${cs.color} bg=${cs.backgroundColor} border=${cs.borderTopColor} opacity=${cs.opacity} filter=${cs.filter} mix=${cs.mixBlendMode}`);
      e=e.parentElement;
    }
    return linha;
  });
  console.log('TRILHA '+JSON.stringify(r,null,1));
});
