/** Agrupa as perguntas de baixa confiança em lacunas. Sem rede e sem banco. */

export interface PerguntaDoHistorico {
  query: string;
  /** Escala 0 a 100; nulo quando o conselho não mediu consenso. */
  confidence_score: number | null;
  created_at: string;
}

export interface LacunaSalva {
  query_normalized: string;
  occurrences: number | null;
  last_seen_at: string | null;
}

export interface Lacuna {
  query: string;
  query_normalized: string;
  occurrences: number;
  last_seen_at: string;
}

/** Abaixo disto a resposta do Oráculo é tratada como "não soube responder". */
const CONFIANCA_MINIMA = 60;

export const normalizar = (q: string): string =>
  q.toLowerCase().trim().replace(/\s+/g, ' ').slice(0, 500);

/**
 * Uma lacuna por pergunta. O histórico é relido a cada análise, então só soma às ocorrências o que
 * apareceu depois da última vez: analisar duas vezes seguidas não pode dobrar a contagem.
 */
export function agruparLacunas(
  historico: PerguntaDoHistorico[],
  salvas: LacunaSalva[],
): Lacuna[] {
  const anteriores = new Map(salvas.map((s) => [s.query_normalized, s]));
  const lacunas = new Map<string, Lacuna>();
  for (const h of historico) {
    if (h.confidence_score === null || h.confidence_score >= CONFIANCA_MINIMA) continue;
    const chave = normalizar(h.query);
    if (!chave) continue;
    const salva = anteriores.get(chave);
    const nova = !salva?.last_seen_at || h.created_at > salva.last_seen_at;
    const lacuna = lacunas.get(chave) ?? {
      query: h.query.slice(0, 1000),
      query_normalized: chave,
      occurrences: salva?.occurrences ?? 0,
      last_seen_at: salva?.last_seen_at ?? h.created_at,
    };
    if (nova) lacuna.occurrences++;
    if (h.created_at > lacuna.last_seen_at) lacuna.last_seen_at = h.created_at;
    lacunas.set(chave, lacuna);
  }
  return [...lacunas.values()];
}
