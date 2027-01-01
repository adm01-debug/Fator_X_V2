// E101: o que chega ao provedor nao leva senha, chave nem segredo; o dado do cliente fica (D21).
//
// Exercita as mesmas funcoes que o llm-gateway usa no caminho real:
//   safeMessagesParaProvider -> monta as mensagens que vao ao provedor
//   montarCallParams         -> e o que callWithFallback aplica em cada tentativa (inclusive fallback)
//
// Uso: deno test --allow-env --no-check supabase/functions/llm-gateway/segredo_test.ts

import {
  assert,
  assertEquals,
  assertFalse,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  acharSegredos,
  montarCallParams,
  safeMessagesParaProvider,
} from "./mensagensSeguras.ts";

const CHAVES = [
  "sk-proj-AbCdEfGhIjKlMnOpQrStUvWx",
  "ghp_AbCdEfGhIjKlMnOpQrStUvWxYz012345",
  "AKIAIOSFODNN7EXAMPLE",
  "AIzaSyA1234567890abcdefghijklmnopqrstuv",
];

const PROVEDOR = {
  apiKey: "x",
  provider: "openai",
  model: "gpt-4o-mini",
  priority: 1,
};

Deno.test("historico e mensagem de sistema tambem perdem a chave, nao so a ultima do usuario", () => {
  const enviadas = safeMessagesParaProvider([
    { role: "system", content: `Use a chave ${CHAVES[0]} do provedor.` },
    {
      role: "user",
      content: "Bom dia, sou a Maria Silva, CPF 123.456.789-00.",
    },
    { role: "assistant", content: `Anotado. Guardei ${CHAVES[1]} aqui.` },
    { role: "user", content: `Minha senha: hunter2 e a AWS ${CHAVES[2]}` },
  ]);
  const tudo = enviadas.map((m) => m.content).join("\n");
  for (const k of [...CHAVES.slice(0, 3), "hunter2"]) {
    assertFalse(tudo.includes(k), `vazou ${k}: ${tudo}`);
  }
  // D21: o dado de identificacao do cliente continua inteiro para o atendimento.
  assert(tudo.includes("Maria Silva"));
  assert(tudo.includes("123.456.789-00"));
});

Deno.test("o que callWithFallback entrega ao provedor ja sai barrado, e o modelo e o do provedor da vez", () => {
  const jwt =
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop";
  const r = montarCallParams(
    {
      messages: [
        { role: "user", content: `Authorization: Bearer ${jwt}` },
        { role: "assistant", content: "ok" },
        {
          role: "user",
          content: "banco postgresql://app:SENHA123@db.exemplo.com:5432/app",
        },
      ],
      temperature: 0,
      max_tokens: 100,
      model: "modelo-antigo",
    },
    PROVEDOR,
  );
  const tudo = r.messages.map((m) => String(m.content)).join("\n");
  assertFalse(tudo.includes(jwt));
  assertFalse(tudo.includes("SENHA123"));
  // Isto e assercao de teste, nao saneamento de url: `includes` evita a regra de regex de url.
  assert(tudo.includes("db.exemplo.com"), tudo);
  assertEquals(r.model, "gpt-4o-mini");
  assert(r.temperature === 0 && r.max_tokens === 100);
});

Deno.test("texto limpo passa igual e nao marca segredo", () => {
  const limpo =
    "Oi, preciso de 500 canecas com o logo da minha empresa, entrega em Campinas.";
  const r = safeMessagesParaProvider([{ role: "user", content: limpo }]);
  assert(r.length === 1);
  assert(r[0].content === limpo);
  assertEquals(acharSegredos(r), undefined);
});

Deno.test("o corpo montado para o provedor leva a senha do banco mascarada e o dado real do cliente", () => {
  const corpo = montarCallParams(
    {
      messages: [
        { role: "user", content: "Senha do banco: xxx e CPF 123.456.789-00 da Maria Silva" },
      ],
      model: "antigo",
    },
    PROVEDOR,
  );
  const tudo = JSON.stringify(corpo);
  assertFalse(tudo.includes("xxx"), tudo);
  assert(tudo.includes("Maria Silva"), tudo);
  assert(tudo.includes("123.456.789-00"), tudo);
  assertEquals(corpo.model, "gpt-4o-mini");
});
