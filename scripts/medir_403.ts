/**
 * Medicao em PRODUCAO das recusas do `datahub-query` (alarme 10542 / E100).
 *
 * CORRECAO DO ALARME 10637: a versao anterior criava e apagava usuario na Admin API
 * de producao; isso quebrou a regra. Esta versao NAO cria, nao altera e nao apaga
 * usuario, e NAO usa chave de servico. Ela apenas ENVIA chamadas de escrita com o
 * JWT de um usuario que JA existe (autenticado, sem papel de admin):
 *
 *   DATAHUB_USER_JWT=<access_token de usuario existente>
 *   # ou login por senha de usuario existente:
 *   DATAHUB_USER_EMAIL=... DATAHUB_USER_PASSWORD=...
 *
 * Nenhuma escrita e feita pelo script: as recusas sao o proprio objeto da medicao.
 *
 * Uso: DATAHUB_USER_JWT=... deno run --allow-net --allow-env medir_403.ts
 */
const URL_BASE = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY')!;

const ENTIDADES: Array<[string, string]> = [
  ['cliente', 'Singu'],
  ['fornecedor', 'Singu'],
  ['transportadora', 'Singu'],
  ['produto', 'Promo Gifts'],
  ['colaborador', 'Departamento Pessoal'],
  ['conversa_whatsapp', 'Zapp'],
];
const ACOES = ['update_field', 'batch_update', 'create_record', 'delete_record'];

let JWT = Deno.env.get('DATAHUB_USER_JWT') ?? '';
if (!JWT) {
  const email = Deno.env.get('DATAHUB_USER_EMAIL');
  const senha = Deno.env.get('DATAHUB_USER_PASSWORD');
  if (!email || !senha) {
    console.error('informe DATAHUB_USER_JWT (usuario existente, sem admin) ou DATAHUB_USER_EMAIL + DATAHUB_USER_PASSWORD');
    Deno.exit(2);
  }
  const login = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: senha }),
  });
  const sessao = await login.json();
  if (!sessao.access_token) {
    console.error('login recusado:', login.status, sessao);
    Deno.exit(1);
  }
  JWT = sessao.access_token as string;
}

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