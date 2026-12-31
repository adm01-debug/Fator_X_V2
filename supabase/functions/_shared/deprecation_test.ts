// Descontinuacao de versao de contrato: o aviso sai nos cabecalhos e a versao
// descontinuada continua validando igual. Sem o segundo, descontinuar quebraria
// o cliente; sem o primeiro, a v1 nunca poderia ser aposentada.
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { z } from './mod.ts';
import { parseBody } from './validation.ts';
import { jsonResponse, getCorsHeaders } from './cors.ts';
import { CHAVE_DESCONTINUADAS } from './deprecation.ts';

const ORIGEM = 'https://nexus.promobrindes.com.br';

const ContratoComV1Descontinuada = {
  v1: z.object({ message: z.string().min(1) }),
  v2: z.object({ message: z.string().min(1), source: z.string().min(1) }),
  [CHAVE_DESCONTINUADAS]: {
    v1: { sunset: '2027-06-30', successor: 'v2' },
  },
};

function pedido(corpo: unknown, versao?: string): Request {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Origin: ORIGEM,
  };
  if (versao) headers['x-api-version'] = versao;
  return new Request('https://x.test/', {
    method: 'POST',
    headers,
    body: JSON.stringify(corpo),
  });
}

Deno.test(
  '[descontinuacao] v1 descontinuada continua validando e aceitando o payload antigo',
  async () => {
    const req = pedido({ message: 'oi' }, 'v1');
    const { data, error, version } = await parseBody(req, ContratoComV1Descontinuada);
    assertEquals(error, null, 'a versao descontinuada nao pode passar a recusar payload valido');
    assertEquals(version, 'v1');
    assertEquals((data as { message: string }).message, 'oi');
  },
);

Deno.test('[descontinuacao] a resposta da v1 carrega Deprecation, Sunset e Link', async () => {
  const req = pedido({ message: 'oi' }, 'v1');
  await parseBody(req, ContratoComV1Descontinuada);
  const resposta = jsonResponse(req, { ok: true });
  assertEquals(resposta.headers.get('Deprecation'), 'true');
  assertEquals(resposta.headers.get('Sunset'), 'Wed, 30 Jun 2027 00:00:00 GMT');
  assertEquals(resposta.headers.get('Link'), '<v2>; rel="successor-version"');
});

Deno.test('[descontinuacao] o 422 da versao descontinuada tambem avisa', async () => {
  const req = pedido({ message: '' }, 'v1');
  const { error } = await parseBody(req, ContratoComV1Descontinuada);
  assert(error, 'payload invalido tem de continuar caindo no 422');
  assertEquals(error.status, 422);
  assertEquals(error.headers.get('Deprecation'), 'true');
});

Deno.test('[descontinuacao] v2 nao avisa nada', async () => {
  const req = pedido({ message: 'oi', source: 'teste' }, 'v2');
  const { error } = await parseBody(req, ContratoComV1Descontinuada);
  assertEquals(error, null);
  const resposta = jsonResponse(req, { ok: true });
  assertEquals(resposta.headers.get('Deprecation'), null);
  assertEquals(resposta.headers.get('Sunset'), null);
});

Deno.test('[descontinuacao] contrato sem declaracao nao avisa', async () => {
  const semDeclaracao = { v1: z.object({ message: z.string().min(1) }) };
  const req = pedido({ message: 'oi' }, 'v1');
  await parseBody(req, semDeclaracao);
  assertEquals(jsonResponse(req, { ok: true }).headers.get('Deprecation'), null);
});

Deno.test('[descontinuacao] a chave de declaracao nunca e resolvida como versao', async () => {
  const req = pedido({ message: 'oi' }, CHAVE_DESCONTINUADAS);
  const { error } = await parseBody(req, ContratoComV1Descontinuada);
  assert(error, 'pedir a chave de declaracao como versao tem de ser recusado');
  assertEquals(error.status, 400);
});

Deno.test('[descontinuacao] data invalida na declaracao nao emite cabecalho quebrado', async () => {
  const dataRuim = {
    v1: z.object({ message: z.string().min(1) }),
    [CHAVE_DESCONTINUADAS]: { v1: { sunset: 'nao-e-data', successor: 'v2' } },
  };
  const req = pedido({ message: 'oi' }, 'v1');
  await parseBody(req, dataRuim);
  assertEquals(getCorsHeaders(req).Sunset, undefined);
});

Deno.test('[descontinuacao] o aviso nao vaza para outra requisicao', async () => {
  const comAviso = pedido({ message: 'oi' }, 'v1');
  await parseBody(comAviso, ContratoComV1Descontinuada);
  const outra = pedido({ message: 'oi' }, 'v2');
  await parseBody(outra, ContratoComV1Descontinuada);
  assertEquals(jsonResponse(comAviso, { ok: true }).headers.get('Deprecation'), 'true');
  assertEquals(jsonResponse(outra, { ok: true }).headers.get('Deprecation'), null);
});
