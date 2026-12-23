/**
 * ingestionConfig — parâmetros de chunking escolhidos na UI, efetivamente usados na ingestão.
 *
 * O `IngestionConfigPanel` guardava tamanho do chunk e sobreposição só em `useState`, e o envio
 * para a `rag-ingest` fixava 1000/200 — o ajuste do usuário nunca chegava ao pipeline. Aqui os
 * valores ficam onde o envio enxerga, com os mesmos limites da edge.
 */
export interface IngestionConfig {
  chunkSize: number;
  chunkOverlap: number;
}

const KEY = 'nexus.ingestion_config.v1';
const CHUNK_MIN = 100;
const CHUNK_MAX = 8000;
const OVERLAP_MAX = 2000;

export function defaultIngestionConfig(): IngestionConfig {
  return { chunkSize: 1000, chunkOverlap: 200 };
}

/** Aplica os limites da `rag-ingest` (index.ts:21-22) e mantém a sobreposição menor que o chunk. */
export function normalizarIngestionConfig(
  cfg: Partial<IngestionConfig> | null | undefined,
): IngestionConfig {
  const padrao = defaultIngestionConfig();
  const bruto = Number(cfg?.chunkSize);
  const brutoOverlap = Number(cfg?.chunkOverlap);

  const chunkSize = Number.isFinite(bruto)
    ? Math.min(CHUNK_MAX, Math.max(CHUNK_MIN, Math.round(bruto)))
    : padrao.chunkSize;
  let chunkOverlap = Number.isFinite(brutoOverlap)
    ? Math.min(OVERLAP_MAX, Math.max(0, Math.round(brutoOverlap)))
    : padrao.chunkOverlap;
  // A edge reduz a sobreposição para 20% quando ela alcança o tamanho do chunk; espelhar aqui
  // evita mostrar na tela um valor que não é o que roda.
  if (chunkOverlap >= chunkSize) chunkOverlap = Math.floor(chunkSize * 0.2);
  return { chunkSize, chunkOverlap };
}

export function loadIngestionConfig(): IngestionConfig {
  if (typeof window === 'undefined') return defaultIngestionConfig();
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return defaultIngestionConfig();
    return normalizarIngestionConfig(JSON.parse(raw) as Partial<IngestionConfig>);
  } catch {
    return defaultIngestionConfig();
  }
}

export function saveIngestionConfig(cfg: IngestionConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(normalizarIngestionConfig(cfg)));
  } catch {
    /* localStorage cheio ou bloqueado: o envio cai nos padrões */
  }
}
