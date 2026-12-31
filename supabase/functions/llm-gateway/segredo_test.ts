// E101 — o texto que vai ao modelo nao leva senha, chave nem segredo, e o dado do cliente fica.
//
// O `index.ts` da gateway sobe um `serve()` no import, entao o trecho testado aqui e o mesmo
// que roda no gateway (barrarSegredos sobre TODA mensagem), por copia controlada: o que este
// teste trava e o comportamento que a chamada ao provedor precisa ter.
//
// Uso: deno test --allow-net supabase/functions/llm-gateway/segredo_test.ts

import { assert, assertFalse } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { barrarSegredos } from '../_shared/security.ts';

/** Mesmo laco do llm-gateway: aplica em toda mensagem, nao so na do usuario. */
function mensagensSemSegredo(msgs: { role: string; content: string }[]) {
  return msgs.map((m) => ({ ...m, content: barrarSegredos(m.content).texto }));
}

const CHAVES = [
  'sk-proj-AbCdEfGhIjKlMnOpQrStUvWx',
  'ghp_AbCdEfGhIjKlMnOpQrStUvWxYz012345',
  'AKIAIOSFODNN7EXAMPLE',
  'AIzaSyA1234567890abcdefghijklmnopqrstuv',
];

Deno.test('historico e mensagem de sistema tambem perdem a chave, nao so a ultima do usuario', () => {
  const enviadas = mensagensSemSegredo([
    { role: 'system', content: `Use a chave ${CHAVES[0]} do provedor.` },
    { role: 'user', content: 'Bom dia, sou a Maria Silva, CPF 123.456.789-00.' },
    { role: 'assistant', content: `Anotado. Guardei ${CHAVES[1]} aqui.` },
    { role: 'user', content: `Minha senha: hunter2 e a AWS ${CHAVES[2]}` },
  ]);
  const tudo = enviadas.map((m) => m.content).join('\n');
  for (const k of [...CHAVES.slice(0, 3), 'hunter2']) assertFalse(tudo.includes(k), `vazou ${k}: ${tudo}`);
  // D21: o dado de identificacao do cliente continua inteiro para o atendimento.
  assert(tudo.includes('Maria Silva'));
  assert(tudo.includes('123.456.789-00'));
});

Deno.test('JWT e senha de endereco de banco saem; endereco do banco fica', () => {
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop';
  const r = barrarSegredos(`Authorization: Bearer ${jwt} e banco postgresql://app:SENHA123@db.exemplo.com:5432/app`);
  assertFalse(r.texto.includes(jwt));
  assertFalse(r.texto.includes('SENHA123'));
  // CodeQL js/incomplete-url-substring-sanitization: isto e assercao de teste, nao sanear url
  assert(/db\.exemplo\.com/.test(r.texto), r.texto);
});

Deno.test('texto limpo passa igual e nao marca barrou', () => {
  const limpo = 'Oi, preciso de 500 canecas com o logo da minha empresa, entrega em Campinas.';
  const r = barrarSegredos(limpo);
  assertFalse(r.barrou);
  assert(r.texto === limpo);
});
