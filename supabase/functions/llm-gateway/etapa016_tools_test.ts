// Testes da etapa 016: ferramentas (tools) atravessando a porta de modelo.
//
// O contrato v2 ja declarava `tools`/`tool_choice`, mas nada era repassado ao
// provedor e `normalizeOpenAIResponse` descartava `tool_calls` ? a chamada voltava
// como `stop` com texto vazio. Estes testes travam o comportamento:
//   (a) `toolPayload` converte o formato plano do contrato para o formato OpenAI;
//   (b) `toolPayloadAnthropic` usa `input_schema` e objeto em `tool_choice`;
//   (c) sem ferramenta, nada e enviado (payload identico ao de antes);
//   (d) `tool_calls` do provedor sobrevive à normalizacao, sem mudar o resto.
//
// Uso: deno test --allow-env --no-check supabase/functions/llm-gateway/etapa016_tools_test.ts

import {
  assert,
  assertEquals,
  assertFalse,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  normalizeOpenAIResponse,
  toolPayload,
  toolPayloadAnthropic,
} from "./utils.ts";

const FERRAMENTA = {
  name: "fn_process_contacts_batch",
  description: "Upsert em lote de contatos",
  parameters: {
    type: "object",
    properties: { contatos: { type: "array" } },
    required: ["contatos"],
  },
};

Deno.test("toolPayload: ausente ou vazio nao muda o corpo enviado", () => {
  assertEquals(toolPayload({}), {});
  assertEquals(toolPayload({ tools: [] }), {});
});

Deno.test("toolPayload: formato plano do contrato vira formato OpenAI", () => {
  const out = toolPayload({ tools: [FERRAMENTA], tool_choice: "auto" });
  assertEquals(out.tool_choice, "auto");
  assertEquals(out.tools, [
    {
      type: "function",
      function: {
        name: "fn_process_contacts_batch",
        description: "Upsert em lote de contatos",
        parameters: FERRAMENTA.parameters,
      },
    },
  ]);
});

Deno.test("toolPayload: ferramenta sem parametro ganha schema vazio, nunca undefined", () => {
  const out = toolPayload({ tools: [{ name: "ping" }] }) as {
    tools: Array<{ function: { parameters: unknown; description?: string } }>;
  };
  assertEquals(out.tools[0].function.parameters, {
    type: "object",
    properties: {},
  });
  assertFalse("description" in out.tools[0].function);
});

Deno.test("toolPayloadAnthropic: input_schema e tool_choice em objeto", () => {
  const out = toolPayloadAnthropic({
    tools: [FERRAMENTA],
    tool_choice: "required",
  }) as {
    tools: Array<{ name: string; input_schema: unknown }>;
    tool_choice: unknown;
  };
  assertEquals(out.tools[0].name, "fn_process_contacts_batch");
  assertEquals(out.tools[0].input_schema, FERRAMENTA.parameters);
  assertEquals(out.tool_choice, { type: "any" });
  assertEquals(toolPayloadAnthropic({}), {});
});

Deno.test("normalizeOpenAIResponse: tool_calls sobrevive e finish_reason e preservado", () => {
  const r = normalizeOpenAIResponse({
    choices: [
      {
        message: {
          content: null,
          tool_calls: [
            {
              id: "call_1",
              type: "function",
              function: { name: "ping", arguments: '{"x":1}' },
            },
          ],
        },
        finish_reason: "tool_calls",
      },
    ],
    usage: { prompt_tokens: 10, completion_tokens: 5 },
  });
  assertEquals(r.finish_reason, "tool_calls");
  assertEquals(r.tool_calls?.[0].function.name, "ping");
  assertEquals(r.usage.total_tokens, 15);
});

Deno.test("normalizeOpenAIResponse: sem ferramenta nada de tool_calls aparece", () => {
  const r = normalizeOpenAIResponse({
    choices: [{ message: { content: "ok" }, finish_reason: "stop" }],
  });
  assert(r.tool_calls === undefined);
  assertEquals(r.content, "ok");
});
