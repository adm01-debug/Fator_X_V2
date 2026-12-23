import { appendFileSync } from 'node:fs';
const MCP_URL = process.env.DB_MCP_URL;
let sid = null;
async function rpc(method, params, notif = false) {
  const h = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  if (sid) h['mcp-session-id'] = sid;
  const r = await fetch(MCP_URL, { method: 'POST', headers: h, body: JSON.stringify({ jsonrpc: '2.0', id: notif ? undefined : Date.now(), method, params }) });
  const ns = r.headers.get('mcp-session-id'); if (ns) sid = ns;
  if (notif) return null;
  const raw = await r.text();
  return raw.startsWith('{') ? JSON.parse(raw) : JSON.parse((raw.split('\n').find(l => l.startsWith('data:')) || 'data:{}').slice(5));
}
async function sql(q) {
  const p = await rpc('tools/call', { name: 'supabase_db_query', arguments: { query: q, read_only: true } });
  const t = p?.result?.content?.[0]?.text ?? p?.content?.[0]?.text;
  try { const j = JSON.parse(t); return j.results?.[0]?.rows ?? j.rows ?? []; }
  catch { throw new Error(String(t).slice(0, 200)); }
}
await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'diag', version: '1' } });
await rpc('notifications/initialized', {}, true);
const Q = {
  routing_config_existe: "SELECT to_regclass('public.agent_routing_config')::text AS n",
  routing_config_total: 'SELECT count(*)::int AS n FROM public.agent_routing_config',
  routing_config_por_fonte: "SELECT coalesce(source,'(null)') AS n, count(*)::int AS q FROM public.agent_routing_config GROUP BY 1",
  crm_events_existe: "SELECT to_regclass('public.crm_events')::text AS n",
  workspaces: 'SELECT count(*)::int AS n FROM public.workspaces',
  agents: 'SELECT count(*)::int AS n FROM public.agents',
};
const out = [];
for (const [k, q] of Object.entries(Q)) {
  try { const r = await sql(q); out.push(`${k}=${JSON.stringify(r)}`); }
  catch (e) { out.push(`${k}=ERRO(${String(e.message).slice(0, 100)})`); }
}
const line = 'DIAG ' + out.join(' | ');
console.log(line);
appendFileSync(process.env.GITHUB_STEP_SUMMARY, '\n### ' + line + '\n');
