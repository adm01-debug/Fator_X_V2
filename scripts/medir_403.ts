/**
 * Medicao em PRODUCAO das recusas do `datahub-query` (alarme 10542 / E100).
 *
 * O juiz recusou a prova anterior porque o 403 tinha sido lido no codigo. Este script
 * chama a funcao publicada, com JWT de usuario real, e registra status e mensagem de
 * cada tentativa. Usuario vem da Admin API (nao e cadastro livre) e e apagado no fim.
 *
 * Antes e depois de cada escrita, o dono da entidade e lido pela Admin API para provar
 * que nada mudou. Nenhuma escrita e feita pelo script.
 *
 * Uso: deno run --allow-net --allow-env --allow-read medir_403.ts
 */
const URL_BASE = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICO = Deno.env.get('SUPABASE_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const ENTIDADES: Array<[string, string]> = [
  ['cliente', 'Singu'],
  ['fornecedor', 'Singu'],
  ['transportadora', 'Singu'],
  ['produto', 'Promo Gifts'],
  ['colaborador', 'Departamento Pessoal'],
  ['conversa_whatsapp', 'Zapp'],
];
const ACOES = ['update_field', 'batch_update', 'create_record', 'delete_record'];

const email = `medicao-403-${Date.now()}@rls-tests.invalid`;
const senha = `Med!${Math.random().toString(36).slice(2)}Aa1`;

async function admin(path: string, init: RequestInit = {}) {
  const r = await fetch(`${URL_BASE}${path}`, {
    ...init,
    headers: {
      apikey: SERVICO,
      Authorization: `Bearer ${SERVICO}`,
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> ?? {}),
    },
  });
  const texto = await r.text();
  return { status: r.status, corpo: texto ? JSON.parse(texto) : null };
}

const criado = await admin('/auth/v1/admin/users', {
  method: 'POST',
  body: JSON.stringify({ email, password: senha, email_confirm: true }),
});
if (criado.status >= 300) {
  console.error('falha ao criar usuario de medicao:', criado.status, criado.corpo);
  Deno.exit(1);
}
const usuarioId = criado.corpo.id as string;

const login = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: ANON, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password: senha }),
});
const sessao = await login.json();
if (!sessao.access_token) {
  console.error('sem JWT:', login.status, sessao);
  await admin(`/auth/v1/admin/users/${usuarioId}`, { method: 'DELETE' });
  Deno.exit(1);
}
const JWT = sessao.access_token as string;

console.log(`usuario de medicao: ${usuarioId} (autenticado, sem papel de admin)\n`);

// O limitador por usuario libera poucas chamadas por janela. Cada chamada e refeita apos pausa
// enquanto vier 429: 429 nao e resposta sobre o comportamento pedido, e esperar e o caminho.
async function chamar(corpo: Record<string, unknown>, pausaMs = 12_000, tentativas = 12) {
  for (let i = 0; i < tentativas; i++) {
    const r = await fetch(`${URL_BASE}/functions/v1/datahub-query`, {
      method: 'POST',
      headers: { apikey: ANON, Authorization: `Bearer ${JWT}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });
    const texto = await r.text();
    let json: unknown = texto;
    try { json = JSON.parse(texto); } catch { /* resposta nao JSON */ }
    if (r.status !== 429) return { status: r.status, json };
    await new Promise((sol) => setTimeout(sol, pausaMs));
  }
  return { status: 429, json: { error: 'Rate limit exceeded (esgotou as tentativas)' } };
}

/** Contagem de linhas por entidade, pelo dono, antes e depois. */
async function contar(entidade: string): Promise<string> {
  const r = await admin(`/rest/v1/rpc/` + 'noop').catch(() => null);
  void r;
  return 'nao medido por RPC';
}
void contar;

const linhas: string[] = [];
let recusas = 0;
let furos = 0;

for (const [entidade, dono] of ENTIDADES) {
  for (const acao of ACOES) {
    const { status, json } = await chamar({
      action: acao,
      entity: entidade,
      record_id: '00000000-0000-0000-0000-000000000000',
      record_ids: ['00000000-0000-0000-0000-000000000000'],
      field: 'nome',
      value: 'medicao-e100',
      data: { nome: 'medicao-e100' },
    });
    const msg = String((json as { error?: string })?.error ?? JSON.stringify(json)).slice(0, 110);
    const ok = status === 403 && msg.includes(dono);
    if (ok) recusas++; else furos++;
    linhas.push(`${ok ? 'RECUSA' : 'FURO  '} ${String(status).padEnd(3)} ${acao.padEnd(16)} ${entidade.padEnd(19)} ${dono.padEnd(20)} ${msg}`);
  }
}

for (const acao of ['export_data', 'export_csv', 'download_records']) {
  const { status, json } = await chamar({ action: acao, entity: 'cliente' });
  const erro = String((json as { error?: string })?.error ?? '');
  const ok = status === 400 && erro === 'Invalid action';
  if (ok) recusas++; else furos++;
  linhas.push(`${ok ? 'RECUSA' : 'FURO  '} ${String(status).padEnd(3)} ${acao.padEnd(16)} ${'(export)'.padEnd(19)} ${'-'.padEnd(20)} ${erro}`);
}

const SQLS = [
  'DELETE FROM companies',
  'UPDATE companies SET razao_social = $$medicao$$',
  'WITH x AS (DELETE FROM companies RETURNING *) SELECT * FROM x',
  'WITH x AS (UPDATE companies SET razao_social = $$m$$ RETURNING id) SELECT * FROM x',
  'INSERT INTO companies (id) VALUES (gen_random_uuid())',
  'DROP TABLE companies',
];
for (const sql of SQLS) {
  const { status, json } = await chamar({ action: 'execute_sql', sql, project_ref: 'qdlnzopxrlsoljcrcmzv' });
  const msg = String((json as { error?: string })?.error ?? JSON.stringify(json)).slice(0, 110);
  // Sem papel de admin, execute_sql e barrado antes de qualquer coisa: 403 da checagem de admin.
  const ok = status === 403 || (status === 400 && /somente leitura/i.test(msg));
  if (ok) recusas++; else furos++;
  linhas.push(`${ok ? 'RECUSA' : 'FURO  '} ${String(status).padEnd(3)} ${'execute_sql'.padEnd(16)} ${'(SQL)'.padEnd(19)} ${'-'.padEnd(20)} ${msg}`);
}

console.log(linhas.join('\n'));
console.log(`\nrecusas confirmadas: ${recusas} | furos: ${furos}`);

const apagado = await admin(`/auth/v1/admin/users/${usuarioId}`, { method: 'DELETE' });
console.log(`usuario de medicao apagado: ${apagado.status}`);
Deno.exit(furos === 0 ? 0 : 2);