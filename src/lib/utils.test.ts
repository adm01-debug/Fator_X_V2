import { describe, expect, it } from "vitest";
import { cn } from "./utils";

describe("cn", () => {
  it("mantem a escala tipografica do projeto junto com a cor", () => {
    expect(cn("text-body-sm text-primary-foreground")).toBe("text-body-sm text-primary-foreground");
    expect(cn("text-meta text-muted-foreground")).toBe("text-meta text-muted-foreground");
    expect(cn("text-title text-foreground")).toBe("text-title text-foreground");
  });

  it("deixa o ultimo tamanho vencer quando dois disputam", () => {
    expect(cn("text-body-sm", "text-caption")).toBe("text-caption");
    expect(cn("text-meta", "text-body-lg")).toBe("text-body-lg");
  });

  it("deixa o ultimo tamanho vencer entre escala e nativo", () => {
    expect(cn("text-body", "text-body-lg")).toBe("text-body-lg");
    expect(cn("text-body-lg", "text-body")).toBe("text-body");
  });

  it("resolve sombras nexus sem apagar a classe", () => {
    expect(cn("shadow-nexus-sm", "shadow-nexus-lg")).toBe("shadow-nexus-lg");
  });
});
