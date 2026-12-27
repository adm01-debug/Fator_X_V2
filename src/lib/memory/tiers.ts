/**
 * Client-side mirror of the Autograph memory-tier thresholds.
 * Fonte de verdade: public.recompute_memory_tier() + supabase/functions/_shared/memory-tiers.ts
 */
export type MemoryTier = "core" | "active" | "warm" | "cold" | "archive";

export const MEMORY_TIERS: MemoryTier[] = ["core", "active", "warm", "cold", "archive"];

/**
 * Arquivar uma memória é vencer o prazo dela: o contexto do agente (llm-gateway, agent-invoke) e
 * `match_memories` já ignoram `expires_at` no passado. A linha nunca sai do banco (ordem do
 * dono, 25/12).
 */
export function marcaDeArquivada(): { tier: MemoryTier; expires_at: string } {
  return { tier: "archive", expires_at: new Date().toISOString() };
}

/** Para `.or()`: só as memórias em uso. */
export function soMemoriaAtiva(): string {
  return `expires_at.is.null,expires_at.gt.${new Date().toISOString()}`;
}

export function computeTier(relevance: number, pinned = false): MemoryTier {
  if (pinned) return "core";
  if (!Number.isFinite(relevance) || relevance < 0) return "archive";
  if (relevance >= 3.0) return "core";
  if (relevance >= 1.5) return "active";
  if (relevance >= 0.5) return "warm";
  if (relevance >= 0.1) return "cold";
  return "archive";
}

/**
 * Tier de uma linha de `agent_memories`: arquivada vence tudo; depois vale o gravado em `tier`
 * (o default do banco, `short_term`, não é desta escala e cai no cálculo).
 */
export function tierDaMemoria(row: {
  tier?: string | null;
  expires_at?: string | null;
  pinned?: boolean;
  relevance_score?: number | null;
}): MemoryTier {
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) return "archive";
  const salvo = MEMORY_TIERS.find((t) => t === row.tier);
  const tier = salvo ?? computeTier(Number(row.relevance_score ?? 0), Boolean(row.pinned));
  // Relevância baixa não é arquivada: "Arquivo" é só o que saiu de uso.
  return tier === "archive" ? "cold" : tier;
}

export const TIER_LABEL_PT: Record<MemoryTier | "all", string> = {
  all: "Todos os tiers",
  core: "Núcleo",
  active: "Ativa",
  warm: "Morna",
  cold: "Fria",
  archive: "Arquivo",
};
