#!/usr/bin/env node
// Testes de check-edge-validation.mjs. Duas camadas:
//   1. fixtures em diretório temporário, para a lógica de classificação;
//   2. o repositório REAL, para que o guard seja cobrado a cada CI — o job
//      `guards.yml` roda `node --test scripts/ci/*.unit.mjs`, e é por aqui que o
//      portão "nenhum endpoint sem validação" entra na pipeline.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  avaliar,
  foraDoContrato,
  lerBaseline,
  scan,
  semComentarios,
  semSchema,
  VALIDACAO_DELEGADA,
} from './check-edge-validation.mjs';

function arvore(funcoes) {
  const raiz = mkdtempSync(path.join(tmpdir(), 'edge-validation-'));
  for (const [nome, conteudo] of Object.entries(funcoes)) {
    mkdirSync(path.join(raiz, nome), { recursive: true });
    writeFileSync(path.join(raiz, nome, 'index.ts'), conteudo);
  }
  return raiz;
}

test('classifica parseBody como contrato canônico', () => {
  const raiz = arvore({
    boa: "const r = await parseBody(req, WebhookReceiverContracts, { defaultVersion: 'v1' });",
  });
  const [f] = scan(raiz);
  assert.equal(f.nome, 'boa');
  assert.equal(f.leCorpo, true);
  assert.equal(f.temSchema, true);
  assert.equal(f.canonico, true);
  assert.deepEqual(semSchema([f]), []);
  assert.deepEqual(foraDoContrato([f]), []);
});

test('zod inline sem envelope compartilhado cai na catraca, não no bloqueio', () => {
  const raiz = arvore({
    meia: `const S = z.object({ a: z.string() });
const p = S.safeParse(await req.json());
if (!p.success) return new Response(JSON.stringify({ error: 'x' }), { status: 400 });`,
  });
  const funcoes = scan(raiz);
  assert.deepEqual(semSchema(funcoes), [], 'tem schema: não é bloqueio');
  assert.deepEqual(foraDoContrato(funcoes), ['meia'], 'mas está fora do envelope canônico');
});

test('lê corpo sem schema nenhum é bloqueio', () => {
  const raiz = arvore({
    crua: 'const body = await req.json().catch(() => ({}));\nconst { id } = body as { id?: string };',
  });
  assert.deepEqual(semSchema(scan(raiz)), ['crua']);
});

test('schema que não toca o corpo da requisição não conta: é bloqueio', () => {
  const raiz = arvore({
    'so-resposta': `const body = await req.json();
const Saida = z.object({ ok: z.boolean() });
const s = Saida.safeParse(await montar());
await db.from('x').insert(body);`,
    decorativo: "const S = z.object({ a: z.string() });\nconst body = JSON.parse(await req.text());",
    'cita-contrato': "import { X } from './c.ts';\nconst v = MeusContracts.v1;\nconst body = await req.json();",
  });
  assert.deepEqual(semSchema(scan(raiz)), ['cita-contrato', 'decorativo', 'so-resposta']);
});

test('clone(), arrayBuffer(), blob() e req.body também são leitura do corpo', () => {
  const raiz = arvore({
    clone: 'const b = await req.clone().json();',
    buffer: 'const b = new Uint8Array(await req.arrayBuffer());',
    blob: 'const b = await request.blob();',
    stream: 'await pipe(req.body);',
  });
  assert.deepEqual(semSchema(scan(raiz)), ['blob', 'buffer', 'clone', 'stream']);
});

test('safeParse sobre o corpo, mesmo por variável intermediária, é validação', () => {
  const raiz = arvore({
    direta: 'const p = contrato.safeParse(await req.json());',
    encadeada:
      'const raw = await req.text();\nlet corpo: unknown;\ntry { corpo = JSON.parse(raw); } catch { return x; }\nconst p = contrato.safeParse(corpo);',
    assinada:
      'const verification = await verifySlackSignature(req, s);\nconst env = JSON.parse(verification.body!);\nconst p = c.safeParse(env);',
  });
  assert.deepEqual(semSchema(scan(raiz)), []);
});

test('edge que não lê corpo não é cobrada', () => {
  const raiz = arvore({ 'health-check': "return jsonResponse(req, { ok: true });" });
  const [f] = scan(raiz);
  assert.equal(f.leCorpo, false);
  assert.deepEqual(semSchema([f]), []);
  assert.deepEqual(foraDoContrato([f]), []);
});

test('verifySlackSignature conta como leitura de corpo', () => {
  const raiz = arvore({
    slack: `const v = await verifySlackSignature(req, secret);
const r = SlackEventsWebhookContracts.v1.safeParse(JSON.parse(v.body));
return validationErrorResponse(req, formatZodErrors(r.error));`,
  });
  const [f] = scan(raiz);
  assert.equal(f.leCorpo, true);
  assert.equal(f.canonico, true);
});

test('validação delegada a helper compartilhado é reconhecida', () => {
  const nome = Object.keys(VALIDACAO_DELEGADA)[0];
  const raiz = arvore({ [nome]: 'serve(recebedor);' });
  const [f] = scan(raiz);
  assert.equal(f.delegada, true);
  assert.equal(f.leCorpo, true);
  assert.deepEqual(semSchema([f]), []);
  assert.deepEqual(foraDoContrato([f]), []);
});

test('pastas com _ (como _shared) e pastas sem index.ts ficam de fora', () => {
  const raiz = arvore({ _shared: 'export const x = 1;', boa: 'await parseBody(req, C);' });
  mkdirSync(path.join(raiz, 'sem-index'), { recursive: true });
  assert.deepEqual(scan(raiz).map((f) => f.nome), ['boa']);
});

test('a catraca só desce', () => {
  const funcoes = [
    { nome: 'a', leCorpo: true, temSchema: true, canonico: false },
    { nome: 'b', leCorpo: true, temSchema: true, canonico: false },
  ];
  assert.equal(avaliar(funcoes, { fora_do_contrato: 2 }).regrediu, false);
  assert.equal(avaliar(funcoes, { fora_do_contrato: 1 }).regrediu, true);
  assert.equal(avaliar(funcoes, { fora_do_contrato: 3 }).melhorou, true);
});

// ── Repositório real ────────────────────────────────────────────────────────

test('repo real: nenhuma edge lê corpo sem schema Zod', () => {
  const faltando = semSchema(scan());
  assert.deepEqual(
    faltando,
    [],
    `edges lendo o corpo sem nenhum schema: ${faltando.join(', ')}. ` +
      'Use parseBody(req, <Contracts>, { defaultVersion: "v1" }) de _shared/mod.ts.',
  );
});

test('repo real: a catraca do envelope 422 não regrediu', () => {
  const r = avaliar(scan(), lerBaseline());
  assert.equal(
    r.regrediu,
    false,
    `${r.fora.length} edges fora do envelope 422 canônico, teto ${r.teto}: ${r.fora.join(', ')}`,
  );
});

test('repo real: baseline está travado no valor medido, não em Infinity', () => {
  const baseline = lerBaseline();
  assert.ok(
    Number.isFinite(baseline.fora_do_contrato),
    'check-edge-validation-baseline.json ausente ou sem fora_do_contrato',
  );
});

// ── Falsos positivos e falsos negativos do casamento por texto ──────────────

test('comentário citando parseBody não conta como validação', () => {
  const raiz = arvore({
    'so-comentario': [
      '// TODO: migrar para parseBody(req, Contracts)',
      'const corpo = await req.json();',
      'return new Response(JSON.stringify({ ok: corpo }));',
    ].join('\n'),
  });
  const [f] = scan(raiz);
  assert.equal(f.leCorpo, true, 'ainda lê o corpo');
  assert.equal(f.temSchema, false, 'comentário não é schema — tem de virar BLOQUEIO');
  assert.deepEqual(semSchema(scan(raiz)), ['so-comentario']);
});

test('bloco de comentário citando validationErrorResponse não conta como envelope', () => {
  const raiz = arvore({
    'comentario-bloco': [
      '/* antes isto usava validationErrorResponse(req, issues) */',
      'const corpo = await req.json();',
      'const S = z.object({ a: z.string() });',
      'if (!S.safeParse(corpo).success) return new Response("ruim", { status: 400 });',
    ].join('\n'),
  });
  const [f] = scan(raiz);
  assert.equal(f.temSchema, true);
  assert.equal(f.canonico, false, 'comentário não põe a edge dentro do contrato');
});

test('semComentarios preserva URL com //', () => {
  const texto = "const u = 'https://esm.sh/zod@4.6.6'; // nota";
  assert.ok(semComentarios(texto).includes('https://esm.sh/zod@4.6.6'));
  assert.ok(!semComentarios(texto).includes('nota'));
});
