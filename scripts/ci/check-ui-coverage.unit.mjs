// Testes do guard de cobertura de UI (`check-ui-coverage.mjs`).
//
// O guard é a única coisa que impede objeto novo de backend nascer sem tela.
// Se ele quebrar em silêncio (regex de import que não casa, bloco do types.ts
// que muda de forma, baseline aceita sem motivo), o repo volta a crescer às
// cegas. Estes testes medem cada peça isolada e depois o repo real.
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync, existsSync } from "node:fs";

import {
  BASELINE,
  semComentarios,
  TIPOS_VALIDOS,
  check,
  edgeFunctions,
  inventario,
  modulosAlcancaveis,
  nomesDoBloco,
  objetosCitados,
  resolverImport,
  specifiersDe,
  violacoes,
} from "./check-ui-coverage.mjs";

function sandbox() {
  return mkdtempSync(join(tmpdir(), "ui-coverage-"));
}

test("specifiersDe pega import, import type, export from e import dinâmico", () => {
  const texto = `
import A from '@/a';
import type { B } from "@/b";
export { C } from \`@/c\`;
const D = await import('./d');
import '@/efeito';
`;
  assert.deepEqual(specifiersDe(texto), ["@/a", "@/b", "@/c", "./d", "@/efeito"]);
});

test("resolverImport resolve @/, relativo, index e ignora pacote externo", () => {
  const dir = sandbox();
  const src = join(dir, "src");
  mkdirSync(join(src, "pasta"), { recursive: true });
  writeFileSync(join(src, "a.ts"), "");
  writeFileSync(join(src, "pasta", "index.tsx"), "");
  writeFileSync(join(src, "vizinho.tsx"), "");

  assert.equal(resolverImport("@/a", join(src, "App.tsx"), src), join(src, "a.ts"));
  assert.equal(resolverImport("@/pasta", join(src, "App.tsx"), src), join(src, "pasta", "index.tsx"));
  assert.equal(resolverImport("./vizinho", join(src, "App.tsx"), src), join(src, "vizinho.tsx"));
  assert.equal(resolverImport("react", join(src, "App.tsx"), src), null);
  assert.equal(resolverImport("@/nao-existe", join(src, "App.tsx"), src), null);
});

test("modulosAlcancaveis segue a cadeia e não entra em teste", () => {
  const dir = sandbox();
  const src = join(dir, "src");
  mkdirSync(join(src, "test"), { recursive: true });
  mkdirSync(join(src, "__tests__"), { recursive: true });
  writeFileSync(join(src, "App.tsx"), "import './pagina';\nimport './test/x';\nimport './__tests__/y';");
  writeFileSync(join(src, "pagina.ts"), "import './servico';");
  writeFileSync(join(src, "servico.ts"), "import './pagina';"); // ciclo
  writeFileSync(join(src, "orfao.ts"), "");
  writeFileSync(join(src, "test", "x.ts"), "");
  writeFileSync(join(src, "__tests__", "y.ts"), "");

  const alcance = modulosAlcancaveis(join(src, "App.tsx"), src);
  assert.deepEqual(alcance.sort(), [
    join(src, "App.tsx"),
    join(src, "pagina.ts"),
    join(src, "servico.ts"),
  ].sort());
});

test("nomesDoBloco lê só o primeiro nível do bloco pedido", () => {
  const texto = [
    "export type Database = {",
    "  public: {",
    "    Tables: {",
    "      agents: {",
    "        Row: {",
    "          id: string",
    "        }",
    "      }",
    "      workspace_members: {",
    "        Row: {",
    "          id: string",
    "        }",
    "      }",
    "    }",
    "    Views: {",
    "      minha_view: {",
    "        Row: {",
    "          id: string",
    "        }",
    "      }",
    "    }",
    "  }",
    "}",
  ].join("\n");
  assert.deepEqual(nomesDoBloco(texto, "Tables"), ["agents", "workspace_members"]);
  assert.deepEqual(nomesDoBloco(texto, "Views"), ["minha_view"]);
  assert.deepEqual(nomesDoBloco(texto, "Functions"), []);
});

test("edgeFunctions ignora pastas com underscore e arquivo solto", () => {
  const dir = sandbox();
  mkdirSync(join(dir, "minha-edge"));
  mkdirSync(join(dir, "_shared"));
  writeFileSync(join(dir, "README.md"), "");
  assert.deepEqual(edgeFunctions(dir), ["minha-edge"]);
  assert.deepEqual(edgeFunctions(join(dir, "nao-existe")), []);
});

test("objetosCitados exige nome entre aspas; edge entra também por caminho", () => {
  const objetos = [
    { tipo: "table", nome: "agents" },
    { tipo: "table", nome: "orfa" },
    { tipo: "edge", nome: "minha-edge" },
    { tipo: "rpc", nome: "minha_rpc" },
  ];
  const textos = [
    "supabaseExternal.from('agents')",
    "fetch(`${url}/functions/v1/minha-edge`)",
    '.rpc("minha_rpc")',
    "// comentário citando orfa sem aspas",
  ];
  const citados = objetosCitados(textos, objetos);
  assert.ok(citados.has("table:agents"));
  assert.ok(citados.has("edge:minha-edge"));
  assert.ok(citados.has("rpc:minha_rpc"));
  assert.ok(!citados.has("table:orfa"));
});

test("semComentarios não deixa documentação valer como tela", () => {
  const texto = [
    "/** cita `tabela_so_no_comentario` no cabeçalho */",
    "// e from('tabela_so_na_linha')",
    " * e também `outra_no_bloco`",
    "const url = 'https://exemplo.com//caminho';",
    "supabaseExternal.from('tabela_de_verdade')",
  ].join("\n");
  const limpo = semComentarios(texto);
  assert.ok(!limpo.includes("tabela_so_no_comentario"));
  assert.ok(!limpo.includes("tabela_so_na_linha"));
  assert.ok(!limpo.includes("outra_no_bloco"));
  // `//` no meio de string não pode cortar a linha: cortaria chamada real junto.
  assert.ok(limpo.includes("https://exemplo.com//caminho"));
  assert.ok(limpo.includes("tabela_de_verdade"));
});

test("objetosCitados ignora nome que só aparece em comentário", () => {
  const objetos = [
    { tipo: "table", nome: "so_comentada" },
    { tipo: "table", nome: "lida_de_verdade" },
  ];
  const citados = objetosCitados(
    ["/** `so_comentada` é lida pela edge */\nfrom('lida_de_verdade')"],
    objetos,
  );
  assert.ok(!citados.has("table:so_comentada"));
  assert.ok(citados.has("table:lida_de_verdade"));
});

const OBJETOS = [
  { tipo: "table", nome: "com_tela" },
  { tipo: "table", nome: "justificada" },
  { tipo: "table", nome: "nova_sem_tela" },
];
const CITADOS = new Set(["table:com_tela"]);
const MOTIVO = "partição de audit_log, lida pela tabela-pai em src/pages/AuditPage.tsx";

test("check acusa objeto novo sem tela e sem entrada na baseline", () => {
  const r = check(OBJETOS, CITADOS, {
    meta: { max_gaps_conhecidos: 0 },
    objetos: { "table:justificada": { tipo: "por_desenho", motivo: MOTIVO } },
  });
  assert.deepEqual(r.novosSemJustificativa, ["table:nova_sem_tela"]);
  assert.ok(violacoes(r).some((m) => /sem tela e sem entrada na baseline: table:nova_sem_tela/.test(m)));
});

test("check acusa entrada morta quando o objeto ganhou tela ou saiu do repo", () => {
  const r = check(OBJETOS, CITADOS, {
    meta: { max_gaps_conhecidos: 0 },
    objetos: {
      "table:com_tela": { tipo: "por_desenho", motivo: MOTIVO },
      "table:sumiu_do_repo": { tipo: "por_desenho", motivo: MOTIVO },
      "table:justificada": { tipo: "por_desenho", motivo: MOTIVO },
      "table:nova_sem_tela": { tipo: "por_desenho", motivo: MOTIVO },
    },
  });
  assert.deepEqual(r.baselineMorta, ["table:com_tela", "table:sumiu_do_repo"]);
});

test("check recusa motivo curto, genérico e tipo inválido", () => {
  const r = check(OBJETOS, CITADOS, {
    meta: { max_gaps_conhecidos: 0 },
    objetos: {
      "table:justificada": { tipo: "por_desenho", motivo: "é assim mesmo" },
      "table:nova_sem_tela": { tipo: "nao_quero", motivo: "SEM MOTIVO REGISTRADO" },
    },
  });
  assert.equal(r.entradasInvalidas.length, 3, JSON.stringify(r.entradasInvalidas));
  assert.ok(r.entradasInvalidas.some((m) => /motivo ausente ou genérico/.test(m)));
  assert.ok(r.entradasInvalidas.some((m) => /tipo inválido \(nao_quero\)/.test(m)));
});

test("ratchet: gap acima do teto reprova; dentro do teto passa", () => {
  const baseline = (teto) => ({
    meta: { max_gaps_conhecidos: teto },
    objetos: {
      "table:justificada": { tipo: "gap_conhecido", motivo: MOTIVO },
      "table:nova_sem_tela": { tipo: "gap_conhecido", motivo: MOTIVO },
    },
  });
  const acima = check(OBJETOS, CITADOS, baseline(1));
  assert.equal(acima.gaps.length, 2);
  assert.ok(violacoes(acima).some((m) => /gaps conhecidos subiram para 2, acima do teto 1/.test(m)));
  assert.deepEqual(violacoes(check(OBJETOS, CITADOS, baseline(2))), []);
});

test("baseline aceita só os tipos previstos", () => {
  assert.deepEqual([...TIPOS_VALIDOS].sort(), ["gap_conhecido", "por_desenho"]);
});

test("repo real: inventário não está vazio e a baseline bate com ele", () => {
  const objetos = inventario();
  assert.ok(objetos.length > 400, `inventário com ${objetos.length} objetos — parsing quebrou?`);
  assert.ok(objetos.some((o) => o.tipo === "edge"));
  assert.ok(objetos.some((o) => o.tipo === "table"));
  assert.ok(objetos.some((o) => o.tipo === "view"));
  assert.ok(objetos.some((o) => o.tipo === "rpc"));

  assert.ok(existsSync(BASELINE), "baseline do guard sumiu");
  const baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
  const chaves = new Set(objetos.map(({ tipo, nome }) => `${tipo}:${nome}`));
  for (const chave of Object.keys(baseline.objetos ?? {})) {
    assert.ok(chaves.has(chave), `baseline cita objeto que não existe mais: ${chave}`);
  }
  // O teto acompanha exatamente os gaps registrados: folga no teto deixa entrar
  // gap novo sem ninguém decidir. Hoje é 1 (table:security_config, que depende
  // de uma migration que falta em produção).
  const gaps = Object.entries(baseline.objetos ?? {}).filter(([, v]) => v.tipo === "gap_conhecido");
  assert.equal(baseline.meta?.max_gaps_conhecidos, gaps.length, "teto e gaps registrados divergem");
  assert.ok(gaps.length <= 1, `gaps conhecidos subiram para ${gaps.length}: o guard é ratchet`);
});

test("edge chamada com query string no nome conta como citada", () => {
  const objetos = [{ tipo: "edge", nome: "webhook-receiver" }];
  const texto = "await invokeEdge(`webhook-receiver?path=${encodeURIComponent(p)}&teste=1`);";
  assert.deepEqual([...objetosCitados([texto], objetos)], ["edge:webhook-receiver"]);
  assert.deepEqual([...objetosCitados(["const x = 'webhook-receiver-antigo';"], objetos)], []);
});

// O guard inteiro, sobre o repositório: nenhum workflow chama check-ui-coverage.mjs direto, e
// conferir só a baseline deixava objeto novo sem tela passar.
test("repo real: nenhum objeto de backend sem tela e sem justificativa", () => {
  const objetos = inventario();
  const textos = modulosAlcancaveis().map((f) => readFileSync(f, "utf8"));
  assert.ok(textos.length > 500, `só ${textos.length} módulos alcançáveis — a travessia quebrou?`);
  const baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
  assert.deepEqual(violacoes(check(objetos, objetosCitados(textos, objetos), baseline)), []);
});
