// Roteamento do deploy gradual (canary) compartilhado pelo llm-gateway.
//
// canaryService grava agents.config.canary = { traffic, candidate_version,
// rolled_back_at } e a tela /canary anunciava o percentual, mas nada no
// runtime lia o documento: todas as execucoes saiam com agents.version e as
// metricas das duas versoes eram do mesmo prompt.

/** Hash estavel de uma chave em [0, 100): a coorte de uma sessao precisa ser a
 *  mesma em toda chamada, senao o usuario alterna entre versoes. */
export function fatiaDaCoorte(chave: string): number {
  let h = 2166136261;
  for (let i = 0; i < chave.length; i++) {
    h ^= chave.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % 100;
}

export interface DecisaoCanary {
  /** true quando esta requisicao deve rodar a versao candidata. */
  canary: boolean;
  /** Versao candidata valida; null quando nao ha canary ativo. */
  candidata: number | null;
}

/** Decide, sem I/O, se a requisicao cai na fatia do canary. */
export function decidirCanary(
  canary: Record<string, unknown> | null | undefined,
  versaoEstavel: number | null,
  coorte: string | null | undefined,
): DecisaoCanary {
  const cfg = canary ?? {};
  const trafego = typeof cfg.traffic === 'number' ? cfg.traffic : 0;
  const candidata = typeof cfg.candidate_version === 'number' ? cfg.candidate_version : null;
  const ativo =
    !cfg.rolled_back_at &&
    trafego > 0 &&
    trafego < 100 &&
    candidata !== null &&
    (versaoEstavel === null || candidata > versaoEstavel) &&
    Boolean(coorte);
  if (!ativo) return { canary: false, candidata: null };
  const dentro = fatiaDaCoorte(String(coorte)) < trafego;
  return dentro ? { canary: true, candidata } : { canary: false, candidata: null };
}
