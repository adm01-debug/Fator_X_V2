// Contrato do pingTarget: 401/403 = "a sonda nao passou pela identidade", NAO verde.
//
// Medido em 31/12/2026 em producao: o `llm-gateway` exige token de usuario e a sonda
// sai com service_role -> 401 sempre. Ate entao o runner contava qualquer status < 500
// como sucesso, entao o painel ficava verde sem nunca ter medido o modelo.
//
// Uso: deno test --allow-net --allow-env --no-check supabase/functions/synthetic-runner/sonda_test.ts

import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { pingTarget } from './sonda.ts';

Deno.test('200 conta como vivo', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = (() => Promise.resolve(new Response('{}', { status: 200 }))) as typeof fetch;
  try {
    const r = await pingTarget('llm-gateway');
    assertEquals(r.success, true);
    assertEquals(r.error, null);
  } finally { globalThis.fetch = orig; }
});

Deno.test('401 do gateway NAO e sucesso nem queda: marca nao mediu', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = (() => Promise.resolve(new Response('{}', { status: 401 }))) as typeof fetch;
  try {
    const r = await pingTarget('llm-gateway');
    assertEquals(r.success, false);
    assertEquals(r.error, 'HTTP 401: sonda nao autenticada (nao mediu o alvo)');
  } finally { globalThis.fetch = orig; }
});

Deno.test('403 tambem nao mede', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = (() => Promise.resolve(new Response('{}', { status: 403 }))) as typeof fetch;
  try {
    const r = await pingTarget('llm-gateway');
    assertEquals(r.success, false);
  } finally { globalThis.fetch = orig; }
});

Deno.test('5xx continua queda', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = (() => Promise.resolve(new Response('erro', { status: 502 }))) as typeof fetch;
  try {
    const r = await pingTarget('agent-workflow-runner');
    assertEquals(r.success, false);
    assertEquals(r.error, 'HTTP 502');
  } finally { globalThis.fetch = orig; }
});
