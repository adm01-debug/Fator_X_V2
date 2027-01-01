import { assert, assertFalse, assertEquals } from "jsr:@std/assert";
import { montarCallParams } from "./mensagensSeguras.ts";
import { callOpenAICompatible } from "./providers.ts";

const PROVEDOR = { provider: "openai", model: "gpt-4o-mini" };

Deno.test("E101: o corpo que o provedor recebe tem segredo mascarado e dado de cliente intacto", async () => {
  let capturado: { url: string; body: Record<string, unknown> } | null = null;
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    capturado = { url: String(input), body };
    return Promise.resolve(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "ok" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
  }) as typeof fetch;

  try {
    const params = montarCallParams(
      {
        messages: [
          {
            role: "user",
            content:
              "Cliente Joao Silva, CPF 123.456.789-00, telefone (11) 98888-7777, e-mail joao@exemplo.com.br. " +
              "senha: senha-supersecreta-123, chave: sk-proj-abcdefghijklmnopqrstuvwxyz123456",
          },
        ],
        model: "modelo-antigo",
        temperature: 0,
        max_tokens: 50,
      },
      PROVEDOR,
    );

    await callOpenAICompatible(params, "chave-ficticia", "openai");

    assert(capturado, "o provedor simulado foi chamado");
    const corpo = JSON.stringify(capturado!.body);
    assertFalse(corpo.includes("senha-supersecreta-123"), `senha vazou no corpo: ${corpo}`);
    assertFalse(corpo.includes("sk-proj-abcdefghijklmnopqrstuvwxyz123456"), `chave vazou no corpo: ${corpo}`);
    assert(corpo.includes("Joao Silva"), `nome sumiu: ${corpo}`);
    assert(corpo.includes("123.456.789-00"), `CPF sumiu: ${corpo}`);
    assert(corpo.includes("(11) 98888-7777"), `telefone sumiu: ${corpo}`);
    assert(corpo.includes("joao@exemplo.com.br"), `e-mail sumiu: ${corpo}`);
    assertEquals(capturado!.body.model, "gpt-4o-mini");
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});
