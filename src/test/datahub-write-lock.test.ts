/**
 * Guarda do dono unico: o dado de cliente, fornecedor e transportadora pertence ao
 * Singu; o de produto, ao Promo Gifts. A migration da TAREFA do coordenador manda o
 * DataHub perder as acoes de escrita nesses dois externos. O bloqueio vive no
 * servidor (datahub-query) e na UI; aqui fica o contrato da lista que os dois usam,
 * para que um lado nao saia de sincronia com o outro.
 */
import { describe, it, expect } from "vitest";
import {
  DATAHUB_WRITE_LOCKED_ENTITIES,
  datahubWriteLockOwner,
  datahubWriteLockMessage,
  isDatahubWriteLocked,
} from "@/config/datahub-write-lock";

describe("DataHub nao grava dado de outro sistema", () => {
  it("trava cliente, fornecedor e transportadora no Singu", () => {
    expect(datahubWriteLockOwner("cliente")).toBe("Singu");
    expect(datahubWriteLockOwner("fornecedor")).toBe("Singu");
    expect(datahubWriteLockOwner("transportadora")).toBe("Singu");
  });

  it("trava produto no Promo Gifts", () => {
    expect(datahubWriteLockOwner("produto")).toBe("Promo Gifts");
  });

  it("nao trava as entidades locais do Fator X", () => {
    expect(isDatahubWriteLocked("colaborador")).toBe(false);
    expect(isDatahubWriteLocked("conversa_whatsapp")).toBe(false);
    expect(datahubWriteLockOwner(undefined)).toBeNull();
    expect(datahubWriteLockMessage(undefined)).toBe("");
  });

  it("explica a trava nomeando o sistema dono", () => {
    expect(datahubWriteLockMessage("produto")).toContain("Promo Gifts");
    expect(datahubWriteLockMessage("cliente")).toContain("Singu");
  });

  it("o espelho do servidor lista exatamente as 4 entidades travadas", () => {
    expect(Object.keys(DATAHUB_WRITE_LOCKED_ENTITIES).sort()).toEqual([
      "cliente",
      "fornecedor",
      "produto",
      "transportadora",
    ]);
  });
});