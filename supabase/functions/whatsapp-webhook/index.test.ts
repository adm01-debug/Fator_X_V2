// Prova OFFLINE da edge `whatsapp-webhook`: o módulo real, com o servidor e o banco trocados
// por dublês. Nenhuma porta aberta e nenhuma chamada à rede.
//
// Por que existe: o teste vivo (`_shared/edge-contract_test.ts`) mandava corpo sem assinatura
// para a edge publicada, e cada recusa grava uma linha em `whatsapp_webhook_events` — 2.379
// linhas `invalid_signature` em produção, todas da CI. A recusa por assinatura (401 + trilha)
// passou a ser provada aqui; o teste vivo ficou só com o que é recusado antes de gravar.
//
// Local: deno test --allow-net --allow-env --allow-read --no-check \
//          supabase/functions/whatsapp-webhook/index.test.ts
// CI:    importado por `_shared/contract-schemas_test.ts`.

import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

type Linha = Record<string, unknown>;
type Evento = { request: Request; respondWith: (r: Response | Promise<Response>) => Promise<void> };

const SEGREDO_META = 'segredo-meta-de-teste';
const AMBIENTE: Record<string, string> = {
  SUPABASE_URL: 'http://banco.invalid',
  SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste',
  WHATSAPP_META_APP_SECRET: SEGREDO_META,
};

/** Sobe a edge real uma vez e devolve como chamá-la. O `serve` do std pega o servidor de mentira. */
let subida: Promise<(req: Request) => Promise<Response>> | null = null;
function edge(): Promise<(req: Request) => Promise<Response>> {
  subida ??= (async () => {
    const fila: Evento[] = [];
    let acordar: (() => void) | null = null;
    const deno = Deno as unknown as Record<string, unknown>;
    const listenReal = deno.listen;
    let conexoes = 0;
    deno.listen = () => ({
      addr: { transport: 'tcp', hostname: '127.0.0.1', port: 0 },
      // Uma conexão só; a segunda espera para sempre.
      accept: () => (conexoes++ === 0 ? Promise.resolve({}) : new Promise(() => {})),
      close: () => {},
    });
    deno.serveHttp = () => ({
      nextRequest: async () => {
        while (fila.length === 0) await new Promise<void>((r) => (acordar = r));
        return fila.shift()!;
      },
      close: () => {},
    });
    await import('./index.ts');
    deno.listen = listenReal;
    return (request: Request) =>
      new Promise<Response>((resolve) => {
        fila.push({ request, respondWith: async (r) => resolve(await r) });
        acordar?.();
      });
  })();
  return subida;
}

/** Chama a edge com o banco de mentira e devolve a resposta e o que ela tentou gravar. */
async function chamar(corpo: unknown, headers: Record<string, string> = {}) {
  const gravacoes: { tabela: string; linha: Linha }[] = [];
  const fetchReal = globalThis.fetch;
  const antes = Object.fromEntries(Object.keys(AMBIENTE).map((k) => [k, Deno.env.get(k)]));
  for (const [k, v] of Object.entries(AMBIENTE)) Deno.env.set(k, v);
  globalThis.fetch = (async (entrada: Request | URL | string, init?: RequestInit) => {
    const req = new Request(entrada, init);
    const url = new URL(req.url);
    assertEquals(url.host, 'banco.invalid', `a edge tentou sair para a rede: ${url}`);
    const tabela = url.pathname.split('/').pop() ?? '';
    if (req.method === 'POST' && !url.pathname.includes('/rpc/')) {
      const linhas = await req.json();
      for (const linha of Array.isArray(linhas) ? linhas : [linhas]) gravacoes.push({ tabela, linha });
      return new Response(null, { status: 201 });
    }
    return Response.json([], { status: 200 });
  }) as typeof fetch;
  try {
    const resposta = await (await edge())(
      new Request('http://edge.invalid/whatsapp-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
      }),
    );
    const texto = await resposta.text();
    return {
      status: resposta.status,
      corpo: JSON.parse(texto) as Linha,
      eventos: gravacoes.filter((g) => g.tabela === 'whatsapp_webhook_events').map((g) => g.linha),
      // `edge_invocations` é a telemetria de toda edge, não dado do WhatsApp.
      outras: gravacoes.filter(
        (g) => !['whatsapp_webhook_events', 'edge_invocations'].includes(g.tabela),
      ),
    };
  } finally {
    globalThis.fetch = fetchReal;
    for (const [k, v] of Object.entries(antes)) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
}

async function assinar(corpo: string, segredo: string): Promise<string> {
  const chave = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(segredo),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(corpo));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, '0')).join('');
}

const META = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });

// O `serve` do std nunca encerra, e o runtime de telemetria roda solto: sem sanitizar.
const caso = (name: string, fn: () => Promise<void>) =>
  Deno.test({ name: `[whatsapp-webhook] ${name}`, fn, sanitizeOps: false, sanitizeResources: false });

caso('contrato v2 violado: 422 com o campo, sem gravar evento', async () => {
  const r = await chamar({ entry: 'not-an-array' }, { 'x-api-version': 'v2' });
  assertEquals(r.status, 422);
  assertEquals(r.corpo.code, 'VALIDATION_ERROR');
  assertEquals((r.corpo.fields as { field: string }[])[0].field, 'entry');
  assertEquals(r.eventos, []);
  assertEquals(r.outras, []);
});

caso('corpo sem assinatura: 401 e a recusa fica na trilha', async () => {
  const r = await chamar({ entry: 'not-an-array' });
  assertEquals(r.status, 401);
  assertEquals(r.corpo.error, 'Invalid signature');
  assertEquals(r.eventos.length, 1);
  assertEquals(r.eventos[0].routing_status, 'invalid_signature');
  assertEquals(r.eventos[0].signature_valid, false);
  assertEquals(r.outras, []);
});

caso('HMAC da Meta: só a assinatura do corpo exato com o segredo certo passa', async () => {
  const certa = await assinar(META, SEGREDO_META);
  const errada = (certa[0] === '0' ? '1' : '0') + certa.slice(1);
  const casos: [string, string, boolean][] = [
    ['certa', `sha256=${certa}`, true],
    ['um caractere trocado', `sha256=${errada}`, false],
    ['tamanho menor', `sha256=${certa.slice(0, 32)}`, false],
    ['outro segredo', `sha256=${await assinar(META, 'outro')}`, false],
    ['de outro corpo', `sha256=${await assinar(`${META} `, SEGREDO_META)}`, false],
  ];
  for (const [nome, assinatura, valida] of casos) {
    const r = await chamar(META, { 'x-hub-signature-256': assinatura });
    assertEquals(r.status === 401, !valida, `${nome}: status ${r.status}`);
    assert(r.eventos.length > 0, `${nome}: nenhum evento na trilha`);
    assertEquals(r.eventos[0].provider, 'meta');
    assertEquals(r.eventos[0].signature_valid, valida, nome);
  }
});

caso('provedor: cabeçalho vence o corpo, e o corpo desempata na ordem da edge', async () => {
  const casos: [string, unknown, Record<string, string>][] = [
    ['twilio', { object: 'whatsapp_business_account' }, { 'x-twilio-signature': 'x' }],
    ['meta', { phone: '1' }, { 'x-hub-signature-256': 'sha256=x' }],
    ['zapi', { instanceId: 'i', event: 'e', instance: 'n' }, {}],
    ['zapi', { phone: '5562' }, {}],
    ['evolution', { event: 'messages.upsert', instance: 'n' }, {}],
    ['meta', { object: 'whatsapp_business_account' }, {}],
    ['unknown', { foo: 1 }, {}],
  ];
  for (const [provedor, corpo, headers] of casos) {
    const r = await chamar(corpo, headers);
    assertEquals(r.status, 401, `${provedor}: sem credencial válida tem de ser recusado`);
    assertEquals(r.eventos[0]?.provider, provedor, JSON.stringify(corpo));
  }
});
