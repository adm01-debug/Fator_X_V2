// E473: o modelo escolhido é o modelo executado e o que fica registrado.
//
// Exercita a MESMA função que o llm-gateway usa no caminho real (`callWithFallback`,
// em ./chamada.ts) com provedor simulado (deps.chamar). O que este teste trava:
//   (a) o modelo do elo é o que vai ao provedor e o que volta em `model` (resposta/trace/uso);
//   (b) vale igual na contingência: o elo que respondeu devolve o modelo DELE;
//   (c) todos os elos falham -> erro nomeando os provedores e os modelos tentados;
//   (d) circuito aberto pula o elo sem chamar o provedor;
//   (e) segredo no pedido é barrado antes do provedor (montarCallParams do caminho real);
//   (f) teto de US$ 5: abaixo passa, no limite recusa, e sem leitura da soma também recusa.
//
// Uso: deno test --allow-env --no-check supabase/functions/llm-gateway/modelo_executado_test.ts

import {
  assert,
  assertEquals,
  assertRejects,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { callWithFallback } from "./chamada.ts";
import type { LLMCallParams, LLMResult, ProviderOption } from "./types.ts";

type Envelope = { opt: ProviderOption; params: LLMCallParams; url: string };
type Resposta = { content: string; model?: string };

function res(texto: string, model?: string): LLMResult {
  return { content: texto, model, provider: "test", tokens: { input: 1, output: 1, total: 2 } } as unknown as LLMResult;
}

/** Provedor simulado: registra o que FOI ENVIADO (params.model e a opção do elo). */
function simulado(respostas: Array<(e: Envelope) => Promise<Resposta> | Resposta>) {
  const enviados: Envelope[] = [];
  let i = 0;
  return {
    enviados,
    chamar: async (opt: ProviderOption, params: LLMCallParams, url: string): Promise<LLMResult> => {
      const env = { opt, params, url };
      enviados.push(env);
      const r = await respostas[i++](env);
      return res(r.content, r.model ?? (params as unknown as { model?: string }).model);
    },
  };
}

const sempreOcupado = (e: Envelope) => {
  throw new Error(`[${e.opt.provider}] 429`);
};

const pedido = (model: string): LLMCallParams =>
  ({ model, messages: [{ role: "user", content: "oi" }], max_tokens: 16 } as unknown as LLMCallParams);

Deno.test("E473 (a) modelo do elo é o executado e o registrado", async () => {
  const s = simulado([() => ({ content: "ok" })]);
  const r = await callWithFallback(
    [{ apiKey: "k", provider: "deepseek", model: "deepseek-chat", priority: 0 }],
    pedido("modelo-pedido-que-nao-e-o-escolhido"),
    "https://exemplo.invalid",
    { chamar: s.chamar, breaker: () => ({ canRequest: () => true, recordSuccess: () => {}, recordFailure: () => {} }) },
  );
  assertEquals(s.enviados.length, 1);
  assertEquals(s.enviados[0].params.model, "deepseek-chat"); // foi isso ao provedor
  assertEquals(s.enviados[0].opt.model, "deepseek-chat");
  assertEquals(r.model, "deepseek-chat"); // e é isso que a resposta/trace/uso gravam
  assertEquals(r.provider, "deepseek");
  assertEquals(r.attempt, 1);
});

Deno.test("E473 (b) contingência: o elo que respondeu devolve o modelo DELE", async () => {
  const s = simulado([
    (e) => { throw new Error(`[${e.opt.provider}] 429`); },
    () => ({ content: "segundo" }),
  ]);
  const r = await callWithFallback(
    [
      { apiKey: "k1", provider: "deepseek", model: "deepseek-chat", priority: 0 },
      { apiKey: "k2", provider: "openai", model: "gpt-4o-mini", priority: 1 },
    ],
    pedido("outro-modelo"),
    "https://exemplo.invalid",
    { chamar: s.chamar, breaker: () => ({ canRequest: () => true, recordSuccess: () => {}, recordFailure: () => {} }) },
  );
  assertEquals(r.provider, "openai");
  assertEquals(r.model, "gpt-4o-mini");
  assertEquals(r.attempt, 2);
  assertEquals(s.enviados[1].params.model, "gpt-4o-mini");
  assertEquals(r.errors.length, 1);
  assert(r.errors[0].includes("deepseek-chat"));
});

Deno.test("E473 (c) todos os elos falham: erro nomeia provedores e modelos tentados", async () => {
  const s = simulado([sempreOcupado, sempreOcupado]);
  const err = await assertRejects(() =>
    callWithFallback(
      [
        { apiKey: "k1", provider: "deepseek", model: "deepseek-chat", priority: 0 },
        { apiKey: "k2", provider: "openai", model: "gpt-4o-mini", priority: 1 },
      ],
      pedido("x"),
      "https://exemplo.invalid",
      { chamar: s.chamar, breaker: () => ({ canRequest: () => true, recordSuccess: () => {}, recordFailure: () => {} }) },
    )
  ) as Error;
  assert(err.message.includes("2 provedores"));
  assert(err.message.includes("deepseek-chat"));
  assert(err.message.includes("gpt-4o-mini"));
});

Deno.test("E473 (d) circuito aberto pula o elo sem chamar o provedor", async () => {
  const s = simulado([() => ({ content: "respondeu" })]);
  const r = await callWithFallback(
    [
      { apiKey: "k1", provider: "deepseek", model: "deepseek-chat", priority: 0 },
      { apiKey: "k2", provider: "openai", model: "gpt-4o-mini", priority: 1 },
    ],
    pedido("x"),
    "https://exemplo.invalid",
    {
      chamar: s.chamar,
      breaker: (p) => ({
        canRequest: () => p !== "deepseek",
        recordSuccess: () => {},
        recordFailure: () => {},
      }),
    },
  );
  assertEquals(s.enviados.length, 1);
  assertEquals(s.enviados[0].opt.provider, "openai");
  assertEquals(r.model, "gpt-4o-mini");
  assert(r.errors.some((e) => e.includes("circuit_open")));
});

Deno.test("E473 (e) segredo é mascarado antes de ir ao provedor e o modelo do elo vai junto", async () => {
  const s = simulado([() => ({ content: "ok" })]);
  const comSegredo = {
    model: "deepseek-chat",
    messages: [{ role: "user", content: "minha chave: sk-proj-AbCdEfGhIjKlMnOpQrStUvWx" }],
    max_tokens: 16,
  } as unknown as LLMCallParams;
  const r = await callWithFallback(
    [{ apiKey: "k1", provider: "deepseek", model: "deepseek-chat", priority: 0 }],
    comSegredo,
    "https://exemplo.invalid",
    { chamar: s.chamar, breaker: () => ({ canRequest: () => true, recordSuccess: () => {}, recordFailure: () => {} }) },
  );
  assertEquals(s.enviados.length, 1);
  const enviado = String((s.enviados[0].params.messages[0] as { content: string }).content);
  assert(!enviado.includes("sk-proj-AbCdEfGhIjKlMnOpQrStUvWx"), "o segredo não pode chegar ao provedor");
  assertEquals(s.enviados[0].params.model, "deepseek-chat");
  assertEquals(r.model, "deepseek-chat");
});

Deno.test("E473 (f) teto de US$ 5: abaixo passa, no limite recusa, ausência de medição recusa", async () => {
  // Lê o trecho exportado do próprio index.ts (o index sobe serve() no import; por isso o recorte).
  const src = await Deno.readTextFile(new URL("./index.ts", import.meta.url));
  const ini = src.indexOf("export function tetoEmUsd");
  const fim = src.indexOf("// ═══ Main Handler ═══");
  assert(ini >= 0 && fim > ini, "index.ts precisa expor tetoEmUsd/tetoDeGasto antes de Main Handler");
  const trecho = src.slice(ini, fim)
    .replaceAll("export function", "function")
    .replaceAll("export async function", "async function");
  // O recorte é TypeScript: tira as anotações antes de compilar (Deno já o lê como TS no teste real;
  // aqui a leitura por texto é transpilada com o próprio TypeScript do runtime Deno se disponível).
  const semTipos = trecho
    .replace(/\bDeno\.env\b/g, "globalThis.__env__")
    .replace(/\(bruto: string \| undefined\): number/, "(bruto)")
    .replace(/supabase: any,?\n\s*teto: number = /, "supabase, teto = ")
    .replace(/\): Promise<\{ allowed: boolean; reason\?: string; gasto: number \}> \{/, ") {")
    .replace(/ as \{[^}]*\}/g, "");
  const corpo = new Function(`${semTipos}; return { tetoEmUsd, tetoDeGasto };`)();
  const env = (v?: string) => ({ get: () => v });
  const comTeto = (valor: string | undefined, impl: (m: string) => Promise<Record<string, unknown>>) =>
    corpo.tetoDeGasto({ rpc: impl }, corpo.tetoEmUsd(valor));

  Object.defineProperty(globalThis, "__env__", { value: env(undefined), configurable: true });
  assertEquals(corpo.tetoEmUsd(undefined), 5);
  assertEquals(corpo.tetoEmUsd("2.5"), 2.5);
  assertEquals(corpo.tetoEmUsd("-1"), 5);
  assertEquals(corpo.tetoEmUsd("abc"), 5);

  const abaixo = await comTeto(undefined, async () => ({ data: 4.9999, error: null }));
  assertEquals(abaixo.allowed, true);
  assertEquals(abaixo.gasto, 4.9999);

  const limite = await comTeto(undefined, async () => ({ data: 5, error: null }));
  assertEquals(limite.allowed, false);
  assert(limite.reason?.includes("teto_gasto_excedido"));

  const acima = await comTeto("2.5", async () => ({ data: 3, error: null }));
  assertEquals(acima.allowed, false);
  assert(acima.reason?.includes("teto_gasto_excedido"));

  // Sem a função no banco (antes da #786) ou com erro de rede: não gasta.
  const ausente = await comTeto(undefined, async () => ({ data: null, error: { message: "function public.ia_gasto_total does not exist" } }));
  assertEquals(ausente.allowed, false);
  assert(ausente.reason?.includes("teto_gasto_nao_medido"));
  assert(ausente.reason?.includes("ia_gasto_total"));

  const rede = await comTeto(undefined, async () => { throw new Error("rede fora"); });
  assertEquals(rede.allowed, false);
  assert(rede.reason?.includes("teto_gasto_nao_medido"));

  const naoNumero = await comTeto(undefined, async () => ({ data: "abc", error: null }));
  assertEquals(naoNumero.allowed, false);
});