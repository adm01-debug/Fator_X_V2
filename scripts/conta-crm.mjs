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
  return raw.startsWith('{') ? JSON.parse(raw) : JSON.parse((raw.split('\n').find(l => l.startsWith('data:')) || 'data:{}').slice(5));
}
async function sql(q) {
  const p = await rpc('tools/call', { name: 'supabase_db_query', arguments: { query: q, read_only: true } });
  const t = p?.result?.content?.[0]?.text ?? p?.content?.[0]?.text;
  try { const j = JSON.parse(t); return j.results?.[0]?.rows ?? j.rows ?? []; }
  catch { throw new Error(String(t).slice(0, 300)); }
}
await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'conta-crm', version: '2' } });
await rpc('notifications/initialized', {}, true);
const out = [];
const qs = {
  bitrix24_webhook_events: 'SELECT count(*)::int AS n FROM public.bitrix24_webhook_events',
  edges_bitrix_publicadas: "SELECT count(*)::int AS n FROM pg_proc WHERE proname ILIKE '%bitrix%'",
  colunas_workspace_secrets: "SELECT string_agg(column_name, ',') AS n FROM information_schema.columns WHERE table_name='workspace_secrets'",
  bitrix_refs_crm: "SELECT count(*)::int AS n FROM public.crm_companies WHERE external_ref IS NOT NULL",
};
for (const [k, q] of Object.entries(qs)) {
  try { const r = await sql(q); out.push(`${k}=${r[0].n}`); }
  catch (e) { out.push(`${k}=ERRO(${String(e.message).slice(0, 120)})`); }
}
const line = 'CONTAGEM2 ' + out.join(' | ');
console.log(line);
appendFileSync(process.env.GITHUB_STEP_SUMMARY, '\n### ' + line + '\n');
