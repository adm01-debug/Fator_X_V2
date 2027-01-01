/**
 * E101: senha, chave e segredo saem do texto antes de chegar ao modelo,
 * e o dado de identificacao do cliente (nome, CPF, telefone, e-mail) fica (D21).
 *
 * Rode com: deno test --allow-env supabase/functions/_shared/segredos.test.ts
 */
import {
  assert,
  assertEquals,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { barrarSegredos } from "./security.ts";

const semSegredo = (t: string) =>
  !/sk-|Bearer|AIza|AKIA|ghp_|xoxb-|BEGIN [A-Z ]*PRIVATE KEY|SENHA123|hunter2|segredo-forte/i
    .test(t);

Deno.test("mascara senha escrita em atribuicao e mantem o nome do cliente", () => {
  const r = barrarSegredos(
    "Oi, sou a Maria Silva. Minha senha: hunter2, nao consigo entrar.",
  );
  assert(r.barrou);
  assertEquals(r.achados[0].nome, "atribuicao");
  assert(!r.texto.includes("hunter2"), r.texto);
  assert(r.texto.includes("Maria Silva"), r.texto);
});

Deno.test("mascara chave de API dos provedores conhecidos", () => {
  for (
    const chave of [
      "sk-proj-AbCdEfGhIjKlMnOpQrStUvWx",
      "sk_live_51H8xYzAbCdEfGhIjKlMn",
      "ghp_AbCdEfGhIjKlMnOpQrStUvWxYz012345",
      "AKIAIOSFODNN7EXAMPLE",
      "AIzaSyA1234567890abcdefghijklmnopqrstuv",
    ]
  ) {
    const r = barrarSegredos(`a chave e ${chave} ta vazando no painel`);
    assert(r.barrou, chave);
    assert(!r.texto.includes(chave), `${chave} -> ${r.texto}`);
    assert(semSegredo(r.texto), r.texto);
  }
});

Deno.test("mascara cabecalho de autorizacao e JWT", () => {
  const jwt =
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop";
  const r = barrarSegredos(`Authorization: Bearer ${jwt}`);
  assert(r.barrou);
  assert(!r.texto.includes(jwt), r.texto);
  assert(r.texto.includes("Bearer"), r.texto);
});

Deno.test("mascara a senha dentro do endereco de banco", () => {
  const r = barrarSegredos("postgresql://app:SENHA123@db.exemplo.com:5432/app");
  assert(r.barrou);
  assert(!r.texto.includes("SENHA123"), r.texto);
  // CodeQL js/incomplete-url-substring-sanitization: e assercao de teste, nao sanear url
  assert(/db\.exemplo\.com/.test(r.texto), r.texto);
});

Deno.test("mascara chave privada inteira", () => {
  const r = barrarSegredos(
    "olha:\n-----BEGIN RSA PRIVATE KEY-----\nMIIEow\n-----END RSA PRIVATE KEY-----",
  );
  assert(r.barrou);
  assert(!r.texto.includes("MIIEow"), r.texto);
});

Deno.test("mascara segredo em atribuicao do WhatsApp", () => {
  const r = barrarSegredos("api_key=abc123def456ghi e o secret: segredo-forte");
  assert(r.barrou);
  assertEquals(r.achados[0].vezes, 2);
  assert(!r.texto.includes("abc123def456ghi"), r.texto);
  assert(!r.texto.includes("segredo-forte"), r.texto);
});

Deno.test("mascara senha de banco escrita com do/da no rotulo", () => {
  const r = barrarSegredos("Senha do banco: xxx");
  assert(r.barrou);
  assert(!r.texto.includes("xxx"), r.texto);
  assert(r.texto.includes("Senha=[SEGREDO BARRADO]"), r.texto);
});

Deno.test("preserva o dado real do cliente (D21): nome, CPF, telefone e e-mail", () => {
  const texto =
    "Meu nome e Joao Pereira, CPF 123.456.789-09, telefone (11) 98765-4321, e-mail joao.pereira@empresa.com.br. Quero orcar 500 canecas.";
  const r = barrarSegredos(texto);
  assertEquals(r.barrou, false);
  assertEquals(r.texto, texto);
});

Deno.test("texto longo sem segredo passa inteiro e sem custo de troca", () => {
  const texto =
    "Preciso de 300 garrafas termicas com logo, entrega em Sao Paulo, nota fiscal.";
  const r = barrarSegredos(texto);
  assertEquals(r.barrou, false);
  assertEquals(r.texto, texto);
  assertEquals(r.achados, []);
});

Deno.test("vazio e nulo nao quebram", () => {
  assertEquals(barrarSegredos("").barrou, false);
  assertEquals(barrarSegredos(undefined as unknown as string).texto, "");
});

Deno.test("a mesma chamada repetida da o mesmo texto (regex com g nao guarda estado)", () => {
  const t = "senha: abc123 senha: abc123";
  const r1 = barrarSegredos(t);
  const r2 = barrarSegredos(t);
  assertEquals(r1.texto, r2.texto);
  assertEquals(r1.achados, r2.achados);
});

Deno.test("rotulo com duas palavras antes do separador e mascarado", () => {
  const r = barrarSegredos("Senha do banco de dados: xyz123");
  assert(r.barrou);
  assert(!r.texto.includes("xyz123"), r.texto);
  assert(r.texto.includes("Senha=[SEGREDO BARRADO]"), r.texto);
});

Deno.test("a marca aplicada nao e reescrita por outro padrao", () => {
  const r = barrarSegredos("api_key=abc123def456ghi");
  assertEquals(r.texto, "api_key=[SEGREDO BARRADO]");
  assertEquals(r.achados[0].vezes, 1);
});
