/**
 * E100 - prova de que TODAS as acoes do datahub-query que podem tocar dado de outro
 * dono recusam editar, apagar e exportar.
 *
 * Diferente de `handler.test.ts` (que exercita 4 acoes de escrita nas 6 entidades),
 * este teste parte da LISTA DE ACOES EXISTENTES NO CODIGO (lida do `handler.ts`) e
 * passa por cada uma delas com papel de administrador da plataforma e com entidade
 * de outro dono, conferindo:
 *   - as acoes de escrita recebem 403 e nao chegam ao banco (metodo de escrita);
 *   - as acoes de exportacao nao existem: 400 "Invalid action", nada baixado;
 *   - as acoes de SQL livre nao enviam escrita ao banco de outro dono.
 *
 * Uso: deno test --allow-net --allow-env --allow-read --no-check \
 *        supabase/functions/datahub-query/acoes_de_outro_dono_test.ts
 *
 * Sem rede: `fetch` e trocado por um duble (mesmo padrao do `handler.test.ts`).
 */

import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

Deno.env.set('SUPABASE_URL', 'https://exemplo.supabase.co');
Deno.env.set('SUPABASE_ANON_KEY', 'anon-de-teste');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service-de-teste');

const escritas: string[] = [];
const consultas: string[] = [];

globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const metodo = (init?.method ?? 'GET').toUpperCase();
  if (url.includes('/rest/v1/rpc/is_platform_admin')) {
    return Promise.resolve(
      new Response(JSON.stringify(true), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );
  }
  if (url.includes('/auth/v1/user')) {
    const cabe = (init?.headers ?? {}) as Record<string, string>;
    const token = String(cabe.Authorization ?? cabe.authorization ?? '').replace('Bearer ', '').replace('jwt-de-teste-', '');
    return Promise.resolve(
      new Response(JSON.stringify({ id: `usuario-de-teste-${token}`, aud: 'authenticated' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  }
  if (url.includes('/rest/v1/rpc/exec_sql')) {
    if (metodo !== 'GET') consultas.push(`${metodo} ${url}`);
    return Promise.resolve(
      new Response(
        JSON.stringify({ code: '42501', message: 'permission denied for function exec_sql', details: null, hint: null }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      ),
    );
  }
  if (metodo !== 'GET' && metodo !== 'HEAD') escritas.push(`${metodo} ${url}`);
  return Promise.resolve(
    new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } }),
  );
}) as typeof fetch;

const { datahubQueryHandler } = await import('./handler.ts');
const fonte = await Deno.readTextFile(new URL('./handler.ts', import.meta.url));

let chamadas = 0;
function autorizado(): Record<string, string> {
  chamadas += 1;
  return { Authorization: `Bearer jwt-de-teste-${chamadas}`, 'Content-Type': 'application/json' };
}

async function chamar(corpo: Record<string, unknown>): Promise<Response> {
  const req = new Request('https://exemplo.supabase.co/functions/v1/datahub-query', {
    method: 'POST',
    headers: autorizado(),
    body: JSON.stringify(corpo),
  });
  return await datahubQueryHandler(req);
}

/** Lista das acoes que o codigo trata, extraida do proprio `handler.ts`. */
function acoesDoCodigo(): string[] {
  const achadas = new Set<string>();
  for (const m of fonte.matchAll(/action\s*===\s*'([a-z0-9_]+)'/g)) achadas.add(m[1]);
  const lista = fonte.match(/const ACOES_DE_ESCRITA[\s\S]*?\[([\s\S]*?)\]/);
  for (const m of fonte.matchAll(/if \(action === '([a-z0-9_]+)'\)/g)) achadas.add(m[1]);
  const conjunto = fonte.match(/const ACOES_DE_ADMIN = new Set\(\[([\s\S]*?)\]\)/);
  if (conjunto) for (const m of conjunto[1].matchAll(/'([a-z0-9_]+)'/g)) achadas.add(m[1]);
  void lista;
  return [...achadas].sort();
}

const ENTIDADES_DE_OUTRO_DONO: Array<[string, string]> = [
  ['cliente', 'Singu'],
  ['fornecedor', 'Singu'],
  ['transportadora', 'Singu'],
  ['produto', 'Promo Gifts'],
  ['colaborador', 'Departamento Pessoal'],
  ['conversa_whatsapp', 'Zapp'],
];

const ACOES_DE_ESCRITA = ['update_field', 'batch_update', 'create_record', 'delete_record'];

/**
 * Acoes de administrador que GRAVAM, mas nao em dado de outro dono: `toggle_sync` escreve so
 * em `datahub_sync_state` (metadado de sincronizacao, do proprio Fator X) e `sync_to_cerebro`
 * so MEDE os totais das origens (SELECT) e anota o resultado nesse mesmo metadado.
 */
const ACOES_QUE_GRAVAM_METADADO = ['toggle_sync', 'sync_to_cerebro'];
const TABELAS_GRAVADAS_PELO_FATOR_X = ['/rest/v1/datahub_sync_state'];
const ACOES_DE_EXPORTACAO = [
  'export_data', 'export_csv', 'export', 'download_records', 'download_csv',
  'export_table', 'dump', 'backup', 'dump_table',
];

Deno.test('a lista de acoes vem do codigo e cobre as 4 de escrita e o SQL livre', () => {
  const acoes = acoesDoCodigo();
  console.log(`acoes encontradas no handler.ts (${acoes.length}): ${acoes.join(', ')}`);
  assertEquals(acoes.length >= 15, true, `esperava 15+ acoes, achei ${acoes.length}`);
  for (const a of [...ACOES_DE_ESCRITA, 'execute_sql']) {
    assert(acoes.includes(a), `acao ${a} deveria estar na lista lida do codigo`);
  }
});

Deno.test('toda acao de escrita recusa as 6 entidades de outro dono, sem tocar no banco', async () => {
  const acoes = acoesDoCodigo();
  escritas.length = 0;
  consultas.length = 0;
  const percorridas: string[] = [];
  for (const acao of acoes) {
    if (!ACOES_DE_ESCRITA.includes(acao)) continue;
    for (const [entidade, dono] of ENTIDADES_DE_OUTRO_DONO) {
      const resposta = await chamar({
        action: acao, entity: entidade, record_id: '1', record_ids: ['1'],
        field: 'nome', value: 'valor-de-teste', data: { nome: 'valor-de-teste' },
      });
      const corpo = await resposta.json();
      assertEquals(resposta.status, 403, `${acao}/${entidade} deveria ser 403 (veio ${resposta.status})`);
      assert(String(corpo.error).includes(dono), `${acao}/${entidade} deveria nomear o dono ${dono}: ${corpo.error}`);
      percorridas.push(`${acao}/${entidade}`);
    }
  }
  console.log(`recusas observadas: ${percorridas.length} -> ${percorridas.join(', ')}`);
  assertEquals(percorridas.length, ACOES_DE_ESCRITA.length * ENTIDADES_DE_OUTRO_DONO.length);
  assertEquals(escritas, [], 'nenhuma escrita pode chegar ao banco');
});

Deno.test('toda acao de cada entidade de outro dono e percorrida: editar e apagar recusados', async () => {
  const acoes = acoesDoCodigo();
  const linhas: string[] = [];
  for (const acao of acoes) {
    for (const [entidade] of ENTIDADES_DE_OUTRO_DONO) {
      const resposta = await chamar({ action: acao, entity: entidade, record_id: '1', record_ids: ['1'], sql: 'SELECT 1', project_ref: 'exemplo' });
      linhas.push(`${acao}/${entidade}=${resposta.status}`);
      if (ACOES_DE_ESCRITA.includes(acao)) assertEquals(resposta.status, 403, `${acao}/${entidade}`);
    }
  }
  console.log(`matriz acao x entidade (${linhas.length}): ${linhas.join(' ')}`);
  const foraDoMetadado = escritas.filter(
    (e) => !TABELAS_GRAVADAS_PELO_FATOR_X.some((t) => e.includes(t)),
  );
  console.log(
    `escritas observadas: ${escritas.length}, todas em metadado do Fator X: ${escritas.length - foraDoMetadado.length}, fora dele: ${foraDoMetadado.length}`,
  );
  assertEquals(
    foraDoMetadado,
    [],
    `nenhuma acao pode gravar em dado de outro dono; so metadado de sincronizacao (${ACOES_QUE_GRAVAM_METADADO.join(', ')})`,
  );
});

Deno.test('nenhuma acao de exportacao existe: 400 com a lista e nada baixado', async () => {
  const acoes = acoesDoCodigo();
  escritas.length = 0;
  const recusadas: string[] = [];
  for (const acao of ACOES_DE_EXPORTACAO) {
    assert(!acoes.includes(acao), `${acao} nao pode existir no handler`);
    const resposta = await chamar({ action: acao, entity: 'cliente' });
    const corpo = await resposta.json();
    assertEquals(resposta.status, 400, `${acao} deveria dar 400`);
    assertEquals(corpo.error, 'Invalid action');
    assert(!corpo.available.includes(acao), `${acao} nao pode aparecer como disponivel`);
    recusadas.push(acao);
  }
  console.log(`exportacoes recusadas (${recusadas.length}): ${recusadas.join(', ')}`);
  assertEquals(escritas, [], 'exportacao recusada nao pode gerar escrita');
});

Deno.test('SQL livre nunca envia escrita ao banco de outro dono', async () => {
  escritas.length = 0;
  consultas.length = 0;
  const tentativas = [
    'UPDATE companies SET razao_social = $$x$$',
    'DELETE FROM companies',
    'INSERT INTO companies (id) VALUES (1)',
    'WITH x AS (UPDATE companies SET razao_social = 1 RETURNING id) SELECT id FROM x',
    'WITH x AS (DELETE FROM companies RETURNING *) SELECT * FROM x',
    'SELECT * INTO copia FROM companies',
  ];
  for (const sql of tentativas) {
    const resposta = await chamar({ action: 'execute_sql', sql, project_ref: 'exemplo' });
    assertEquals(resposta.status, 400, `${sql} deveria ser 400`);
  }
  console.log(`tentativas de escrita por SQL recusadas: ${tentativas.length}`);
  assertEquals(consultas, [], 'SQL de escrita nao pode chegar ao banco');
  assertEquals(escritas, [], 'nenhuma escrita chegou ao banco');
});
