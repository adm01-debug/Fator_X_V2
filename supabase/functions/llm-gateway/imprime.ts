import { montarCallParams } from "./mensagensSeguras.ts";
import { callOpenAICompatible } from "./providers.ts";
let corpo = "";
globalThis.fetch = ((_i: unknown, init?: RequestInit) => {
  corpo = String(init?.body ?? "");
  return Promise.resolve(new Response(JSON.stringify({choices:[{message:{content:"ok"},finish_reason:"stop"}]}), {status:200, headers:{"Content-Type":"application/json"}}));
}) as unknown as typeof fetch;
const p = montarCallParams({ messages: [{ role: "user", content: "Cliente Joao Silva, CPF 123.456.789-00, telefone (11) 98888-7777, e-mail joao@exemplo.com.br. senha: senha-supersecreta-123, chave: sk-proj-abcdefghijklmnopqrstuvwxyz123456" }], model: "modelo-antigo", temperature: 0, max_tokens: 50 }, { provider: "openai", model: "gpt-4o-mini" });
await callOpenAICompatible(p, "chave-ficticia", "openai");
console.log("CORPO CAPTURADO: " + corpo);
