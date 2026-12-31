/**
 * Regras do canary de agentes — funcoes puras, sem rede.
 *
 * A tela `/canary` listava duas versoes fixas no codigo (v3.2.1 estavel e
 * v3.3.0-rc1 canary) com error rate, p95 e CSAT inventados; promover e rollback
 * so mostravam um toast. Aqui ficam as decisoes de negocio (quando o canary esta
 * saudavel, qual versao esta no ar para cada usuario, quais criterios de rollback
 * estao violados) para a pagina aplicar em dados reais.
 */

export type FaixaDeAmostra = 'estavel' | 'canary' | 'sem-trafego';

/** Uma versao publicada do agente, pronta para receber trafego. */
export interface VersaoPublicada {
  version: number;
  environment: string | null;
  promoted_at: string | null;
  created_at: string;
  total: number;
  erros: number;
  p95_ms: number | null;
  csat: number | null;
}

export interface MetricasDeVersao {
  version: number;
  total: number;
  erros: number;
  p95_ms: number;
  csat: number | null;
}

export interface CriterioRollback {
  chave: 'erro' | 'latencia' | 'csat';
  rotulo: string;
  limite: string;
  atual: string;
  violado: boolean;
}

export interface VereditoCanary {
  saudavel: boolean;
  motivo: string;
  criterios: CriterioRollback[];
}

export const DESCRICAO_CRITERIOS = [
  'Error rate do canary acima de 2x o da versão estável (mínimo de 5 p.p. de diferença)',
  'p95 do canary acima de 1.5x o da versão estável (mínimo de 200ms de diferença)',
  'CSAT do canary 10 pontos abaixo da versão estável',
] as const;

export const MINIMO_DE_EXECUCOES = 20;

/** FNV-1a de 32 bits: estavel entre sessoes e barato no cliente. */
export function hashEstavel(valor: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < valor.length; i += 1) {
    hash ^= valor.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/**
 * Decide a faixa de um usuario. `percentual` e o trafego do canary (0 a 100).
 * Sem chave do usuario (sessao anonima) nao ha como manter a coorte estavel,
 * entao o usuario cai na versao estavel.
 */
export function faixaDoUsuario(
  chave: string | null | undefined,
  percentual: number,
): FaixaDeAmostra {
  const pct = Math.max(0, Math.min(100, Math.round(percentual)));
  if (pct <= 0) return 'estavel';
  if (pct >= 100) return 'canary';
  if (!chave) return 'estavel';
  return hashEstavel(chave) % 100 < pct ? 'canary' : 'estavel';
}

export function descreverFaixa(faixa: FaixaDeAmostra): string {
  if (faixa === 'canary') return 'Você está vendo a versão canary.';
  if (faixa === 'estavel') return 'Você está vendo a versão estável.';
  return 'Não há versão recebendo tráfego.';
}

function taxaDeErro(m: MetricasDeVersao): number {
  return m.total > 0 ? (m.erros / m.total) * 100 : 0;
}

function arredondar(valor: number, casas = 2): number {
  const fator = 10 ** casas;
  return Math.round(valor * fator) / fator;
}

/**
 * Compara canary contra estavel. Sem execucoes suficientes em qualquer um dos
 * dois lados o canary NAO e declarado saudavel: promover sem base seria apostar.
 */
export function avaliarCanary(canary: MetricasDeVersao, estavel: MetricasDeVersao): VereditoCanary {
  const criterios: CriterioRollback[] = [];
  const erroCanary = taxaDeErro(canary);
  const erroEstavel = taxaDeErro(estavel);
  const violaErro =
    canary.total >= MINIMO_DE_EXECUCOES && erroCanary > Math.max(erroEstavel * 2, erroEstavel + 5);
  criterios.push({
    chave: 'erro',
    rotulo: 'Error rate',
    limite: '> 2x e +5 p.p. que o estável',
    atual: `${arredondar(erroCanary)}% vs ${arredondar(erroEstavel)}%`,
    violado: violaErro,
  });

  const violaLatencia =
    canary.total >= MINIMO_DE_EXECUCOES &&
    canary.p95_ms > 0 &&
    estavel.p95_ms > 0 &&
    canary.p95_ms > Math.max(estavel.p95_ms * 1.5, estavel.p95_ms + 200);
  criterios.push({
    chave: 'latencia',
    rotulo: 'Latência p95',
    limite: '> 1.5x e +200ms que o estável',
    atual: `${Math.round(canary.p95_ms)}ms vs ${Math.round(estavel.p95_ms)}ms`,
    violado: violaLatencia,
  });

  const temCsat = canary.csat !== null && estavel.csat !== null;
  const violaCsat = temCsat && (canary.csat as number) < (estavel.csat as number) - 10;
  criterios.push({
    chave: 'csat',
    rotulo: 'CSAT',
    limite: 'queda de mais de 10 pontos',
    atual: temCsat
      ? `${arredondar(canary.csat as number, 1)} vs ${arredondar(estavel.csat as number, 1)}`
      : 'sem avaliação',
    violado: violaCsat,
  });

  const violados = criterios.filter((c) => c.violado);
  if (canary.total < MINIMO_DE_EXECUCOES) {
    return {
      saudavel: false,
      motivo: `Canary com ${canary.total} execução(ões); mínimo de ${MINIMO_DE_EXECUCOES} para decidir.`,
      criterios,
    };
  }
  if (estavel.total < MINIMO_DE_EXECUCOES) {
    return {
      saudavel: false,
      motivo: `Versão estável com ${estavel.total} execução(ões); sem base de comparação.`,
      criterios,
    };
  }
  if (violados.length > 0) {
    return {
      saudavel: false,
      motivo: `Critério violado: ${violados.map((c) => c.rotulo).join(', ')}.`,
      criterios,
    };
  }
  return {
    saudavel: true,
    motivo: 'Canary dentro dos critérios — liberado para promover.',
    criterios,
  };
}

/** Converte as linhas de `agent_versions` em metricas por versao. */
export function metricasDaVersao(
  versao: Omit<VersaoPublicada, 'environment' | 'promoted_at' | 'created_at'>,
): MetricasDeVersao {
  return {
    version: versao.version,
    total: versao.total,
    erros: versao.erros,
    p95_ms: versao.p95_ms ?? 0,
    csat: versao.csat,
  };
}

/**
 * Escolhe, entre as versoes publicadas, a estavel (a maior versao promovida) e a
 * canary (a maior versao posterior a ela). Devolve `null` quando nao existe par
 * para comparar — a pagina mostra o estado vazio em vez de inventar numeros.
 */
export function separarVersoes(versoes: VersaoPublicada[]): {
  estavel: VersaoPublicada | null;
  canary: VersaoPublicada | null;
} {
  const ordenadas = [...versoes].sort((a, b) => b.version - a.version);
  const promovida = ordenadas
    .filter((v) => v.environment === 'production' || v.promoted_at !== null)
    .sort((a, b) => (b.promoted_at ?? b.created_at).localeCompare(a.promoted_at ?? a.created_at));
  const estavel = promovida[0] ?? ordenadas[1] ?? null;
  if (!estavel) return { estavel: null, canary: null };
  const canary =
    ordenadas.find((v) => v.version > estavel.version && v.version !== estavel.version) ?? null;
  return { estavel, canary };
}

/** Percentual inicial sugerido a partir do que ja existe no banco. */
export function percentualInicial(
  canary: VersaoPublicada | null,
  estavel: VersaoPublicada | null,
): number {
  if (!canary || !estavel) return 0;
  const total = canary.total + estavel.total;
  if (total === 0) return 10;
  const pct = Math.round((canary.total / total) * 100);
  return Math.max(1, Math.min(100, pct));
}
