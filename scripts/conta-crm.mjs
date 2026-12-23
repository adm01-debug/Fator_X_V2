import { appendFileSync } from 'node:fs';
const MCP_URL = process.env.DB_MCP_URL;
let sid = null;
async function rpc(method, params, notif = false) {
  const h = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  if (sid) h['mcp-session-id'] = sid;
  const r = await fetch(MCP_URL, { method: 'POST', headers: h, body: JSON.stringify({ jsonrpc: '2.0', id: notif ? undefined : Date.now(), method, params }) });
  const ns = r.headers.get('mcp-session-id');
  if (ns) sid = ns;
  if (notif) return null;
  const raw = await r.text();
  const p = raw.startsWith('{') ? JSON.parse(raw) : JSON.parse((raw.split('\n').find(l => l.startsWith('data:')) || 'data:{}').slice(5));
  if (p.error) throw new Error(JSON.stringify(p.error));
  return p.result;
}
async function sql(q) {
  const r = await rpc('tools/call', { name: 'supabase_db_query', arguments: { query: q, read_only: true } });
  const t = r?.content?.[0]?.text;
  const p = JSON.parse(t);
  return p.results?.[0]?.rows ?? p.rows ?? [];
}
await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'conta-crm', version: '1' } });
await rpc('notifications/initialized', {}, true);
const out = [];
for (const t of ['crm_deals','crm_contacts','crm_companies','crm_activities','crm_pipelines','crm_stages','crm_events','bitrix24_webhook_events']) {
  try { const r = await sql(`SELECT count(*)::int AS n FROM public.${t}`); out.push(`${t}=${r[0].n}`); }
  catch (e) { out.push(`${t}=ERRO(${String(e.message).slice(0,60)})`); }
}
const line = 'CONTAGEM ' + out.join(' | ');
console.log(line);
appendFileSync(process.env.GITHUB_STEP_SUMMARY, '\n### ' + line + '\n');
