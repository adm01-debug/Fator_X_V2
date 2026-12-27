import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { describe, it, expect, beforeEach, vi } from "vitest";

/**
 * `getDefaultOpen` do AppLayout, tirada do próprio arquivo: não é exportada, e a cópia da regra
 * que ficava aqui dentro continuava verde com a função real quebrada. O efeito na tela (barra
 * recolhida ao abrir) é provado em design-improvements.test.tsx, "Sidebar Persistence".
 */
const logger = { error: vi.fn() };
const getDefaultOpen = (() => {
  const caminho = resolve(process.cwd(), "src/components/layout/AppLayout.tsx");
  const fonte = ts.createSourceFile(caminho, readFileSync(caminho, "utf8"), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const trechos = fonte.statements.filter(
    (n) =>
      (ts.isFunctionDeclaration(n) && n.name?.text === "getDefaultOpen") ||
      (ts.isVariableStatement(n) && n.getText(fonte).startsWith("const SIDEBAR_KEY")),
  );
  if (trechos.length !== 2) throw new Error("getDefaultOpen ou SIDEBAR_KEY saiu do AppLayout");
  const { outputText } = ts.transpileModule(trechos.map((n) => n.getText(fonte)).join("\n"), {
    compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2022 },
  });
  return new Function("logger", `${outputText}\nreturn getDefaultOpen;`)(logger) as () => boolean;
})();

describe("Sidebar persistence (getDefaultOpen logic)", () => {
  beforeEach(() => {
    localStorage.clear();
    logger.error.mockClear();
  });

  it("returns true when no stored value", () => {
    expect(getDefaultOpen()).toBe(true);
  });

  it("returns false when stored as 'false'", () => {
    localStorage.setItem("nexus-sidebar-state", "false");
    expect(getDefaultOpen()).toBe(false);
  });

  it("returns true when stored as 'true'", () => {
    localStorage.setItem("nexus-sidebar-state", "true");
    expect(getDefaultOpen()).toBe(true);
  });

  it("abre e registra o erro quando o navegador bloqueia o armazenamento", () => {
    const leitura = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    try {
      expect(getDefaultOpen()).toBe(true);
      expect(logger.error).toHaveBeenCalled();
    } finally {
      leitura.mockRestore();
    }
  });
});
