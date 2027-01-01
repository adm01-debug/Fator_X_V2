/**
 * Prova de comportamento das recusas do `datahub-query` (aba Fatos, Query, Identity e Sync).
 *
 * As regras puras ja tem teste em `guardas.test.ts`, mas aquele arquivo nao mostra
 * que o `index.ts` de fato as usa: o handler subia num `serve()` e nao dava para
 * importar. O corpo do handler saiu para `handler.ts` justamente para este arquivo
 * chamar `datahubQueryHandler(req)` de verdade e conferir o status de cada recusa.
 *
 * O que este teste trava (criterio de comportamento, nao de leitura de codigo):
 *   1. as 4 acoes de escrita recusadas nas 6 entidades de outro dono -> 403 com o dono na mensagem;
 *   2. `delete_record` recusado em qualquer entidade -> 403;
 *   3. acao de exportacao (`export_data` e afins) nao existe -> 400, sem baixar nada;
 *   4. `execute_sql` de escrita, inclusive `WITH ... UPDATE/DELETE` -> 400, antes de tocar em banco;
 *   5. a recusa nao gera escrita: o cliente do banco nao recebe `update`/`insert`/`delete`.
 *
 * Uso: deno test --allow-net --allow-env --allow-read --no-check \
 *        supabase/functions/datahub-query/handler.test.ts
 *
 * Nada aqui sai para a rede: `fetch` e trocado por um duble que devolve usuario
 * autenticado e responde ao PostgREST/RPC com corpo vazio.
 */

import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

// ENV antes do import: `requireEnv` roda no primeiro uso dentro do handler.
Deno.env.set('SUPABASE_URL', 'https://exemplo.supabase.co');
Deno.env.set('SUPABASE_ANON_KEY', 'anon-de-teste');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service-de-teste');

const escritas: string[] = [];
const consultas: string[] = [];

/**
 * Duble do fetch (sem rede):
 * - auth: devolve o usuario do JWT de teste, para cada tentativa ser um usuario distinto;
 * - RPC `exec_sql` no banco de outro dono: o PostgREST so executa funcao exposta; aqui o
 *   duble responde como o banco real, com 403 "permission denied for function exec_sql";
 * - RPC is_platform_admin no Fator X: devolve 	rue, para o teste chegar na trava de escrita;
 * - qualquer outra rota: corpo vazio.
 */
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const metodo = (init?.method ?? 'GET').toUpperCase();
  if (url.includes('/rest/v1/rpc/is_platform_admin')) {
    return Promise.resolve(
      new Response(JSON.stringify(true), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  }
  if (url.includes('/auth/v1/user')) {
    const cabe = (init?.headers ?? {}) as Record<string, string>;
    const token = String(cabe.Authorization ?? cabe.authorization ?? '')
      .replace('Bearer ', '')
      .replace('jwt-de-teste-', '');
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
        JSON.stringify({
          code: '42501',
          message: 'permission denied for function exec_sql',
          details: null,
          hint: null,
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      ),
    );
  }
  if (metodo !== 'GET' && metodo !== 'HEAD') escritas.push(`${metodo} ${url}`);
  return Promise.resolve(
    new Response(JSON.stringify([]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}) as typeof fetch;

const { datahubQueryHandler } = await import('./handler.ts');

let chamadas = 0;

/** Cada tentativa e um usuario distinto: o limite em memoria e 5/min por usuario para acao de escrita. */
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

const ACOES_DE_ESCRITA = ['update_field', 'batch_update', 'create_record', 'delete_record'];
const ENTIDADES_DE_OUTRO_DONO: Array<[string, string]> = [
  ['cliente', 'Singu'],
  ['fornecedor', 'Singu'],
  ['transportadora', 'Singu'],
  ['produto', 'Promo Gifts'],
  ['colaborador', 'Departamento Pessoal'],
  ['conversa_whatsapp', 'Zapp'],
];

Deno.test(
  'as 4 acoes de escrita do DataHub recusam as 6 entidades de outro dono com 403',
  async () => {
    for (const [entidade, dono] of ENTIDADES_DE_OUTRO_DONO) {
      for (const acao of ACOES_DE_ESCRITA) {
        const resposta = await chamar({
          action: acao,
          entity: entidade,
          record_id: '1',
          record_ids: ['1'],
          field: 'nome',
          value: 'valor-de-teste',
          data: { nome: 'valor-de-teste' },
        });
        const corpo = await resposta.json();
        assertEquals(resposta.status, 403, `${acao}/${entidade} deveria ser 403`);
        assert(
          String(corpo.error).includes(dono),
          `${acao}/${entidade}: a mensagem deveria nomear o dono ${dono}, veio: ${corpo.error}`,
        );
        assert(
          String(corpo.error).includes('somente leitura'),
          `${acao}/${entidade}: a mensagem deveria dizer que o DataHub e somente leitura`,
        );
      }
    }
    assertEquals(escritas, [], 'nenhuma acao recusada pode chegar ao banco como escrita');
  },
);

Deno.test(
  'delete_record e recusado em qualquer entidade, inclusive nas que o Fator X espelha',
  async () => {
    const resposta = await chamar({ action: 'delete_record', entity: 'empresa' });
    const corpo = await resposta.json();
    assertEquals(resposta.status, 403);
    assert(
      String(corpo.error).includes('nao exclui registros') ||
        String(corpo.error).includes('não exclui registros'),
    );
    assertEquals(escritas, []);
  },
);

Deno.test('acao de exportacao nao existe: 400 com lista de acoes e nada baixado', async () => {
  for (const acao of ['export_data', 'export_csv', 'download_records', 'export']) {
    const resposta = await chamar({ action: acao, entity: 'cliente' });
    const corpo = await resposta.json();
    assertEquals(resposta.status, 400, `${acao} deveria ser recusada com 400`);
    assertEquals(corpo.error, 'Invalid action');
    assert(Array.isArray(corpo.available), 'a resposta deve listar o que existe');
    assert(!corpo.available.includes(acao), `${acao} nao pode aparecer como disponivel`);
    assertEquals(escritas, []);
  }
});

Deno.test('execute_sql: escrita e recusada pela porta, nunca pelo banco', async () => {
  const tentativas = [
    'DELETE FROM companies',
    'UPDATE companies SET razao_social = $$x$$',
    'INSERT INTO companies (id) VALUES (1)',
    'WITH x AS (DELETE FROM companies RETURNING *) SELECT * FROM x',
    'with x as (update companies set razao_social = 1 returning id) select id from x',
    'SELECT * INTO copia FROM companies',
    'DROP TABLE companies',
    'TRUNCATE companies',
  ];
  escritas.length = 0;
  consultas.length = 0;
  for (const sql of tentativas) {
    const resposta = await chamar({ action: 'execute_sql', sql, project_ref: 'exemplo' });
    const corpo = await resposta.json();
    assertEquals(resposta.status, 400, `${sql} deveria ser recusada com 400`);
    assert(
      /somente leitura/i.test(String(corpo.error)),
      `${sql}: motivo inesperado: ${corpo.error}`,
    );
  }
  assertEquals(consultas, [], 'o SQL de escrita nao pode nem ser enviado ao banco de outro dono');
  assertEquals(escritas, [], 'nenhuma escrita chegou ao banco');
});

Deno.test(
  'execute_sql: ate o SELECT volta vazio, porque o banco de outro dono nao expoe consulta livre',
  async () => {
    escritas.length = 0;
    consultas.length = 0;
    const resposta = await chamar({
      action: 'execute_sql',
      sql: 'SELECT 1',
      project_ref: 'exemplo',
    });
    assertEquals(resposta.status, 400, 'o PostgREST do dono recusou a funcao exec_sql');
    const corpo = await resposta.json();
    assert(
      !('rows' in corpo) || (Array.isArray(corpo.rows) && corpo.rows.length === 0),
      'nenhuma linha pode voltar de banco de outro dono',
    );
    assertEquals(escritas, [], 'nem o SELECT aprovado vira escrita');
  },
);

Deno.test('execute_sql e restrito a administrador da plataforma', async () => {
  // Com o RPC de admin devolvendo `false`, a acao nem chega a ser avaliada.
  const original = globalThis.fetch;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.includes('/rest/v1/rpc/is_platform_admin')) {
      return Promise.resolve(
        new Response(JSON.stringify(false), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }
    return original(input, init);
  }) as typeof fetch;
  try {
    const resposta = await chamar({
      action: 'execute_sql',
      sql: 'SELECT 1',
      project_ref: 'exemplo',
    });
    assertEquals(resposta.status, 403);
    const corpo = await resposta.json();
    assert(
      /administradores da plataforma/i.test(String(corpo.error)),
      `motivo inesperado: ${corpo.error}`,
    );
  } finally {
    globalThis.fetch = original;
  }
});
Deno.test('sem cabecalho Authorization a porta recusa e nao executa a acao pedida', async () => {
  consultas.length = 0;
  const antes = escritas.length;
  const req = new Request('https://exemplo.supabase.co/functions/v1/datahub-query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'update_field', entity: 'cliente', field: 'x', value: 1 }),
  });
  const resposta = await datahubQueryHandler(req);
  assert(
    resposta.status === 401 || resposta.status === 400,
    `status inesperado: ${resposta.status}`,
  );
  assertEquals(escritas.length, antes, 'sem usuario nao pode haver escrita');
  assertEquals(consultas, []);
});
