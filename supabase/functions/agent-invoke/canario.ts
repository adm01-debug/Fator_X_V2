/**
 * Divisão de tráfego do canário no atendimento real.
 *
 * A tela `/canary` grava o percentual em `agents.config.canary.traffic` e compara versões, mas
 * ninguém lia o número: todo mundo recebia a versão no ar. As regras são as mesmas de
 * `src/lib/canary/criterios.ts` (a edge não importa código do app); o teste
 * `lote2-e3-atendimento` confere que as duas dão a mesma faixa.
 */
export interface VersaoDoAgente {
  version: number | null;
  environment: string | null;
  promoted_at: string | null;
  created_at: string | null;
  system_prompt: string | null;
  model: string | null;
  config: Record<string, unknown> | null;
}

/** FNV-1a de 32 bits, igual a `hashEstavel` do app. */
function hashEstavel(valor: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < valor.length; i += 1) {
    hash ^= valor.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

export function faixaDoUsuario(chave: string | null, percentual: number): 'estavel' | 'canary' {
  const pct = Math.max(0, Math.min(100, Math.round(percentual)));
  if (pct <= 0) return 'estavel';
  if (pct >= 100) return 'canary';
  if (!chave) return 'estavel';
  return hashEstavel(chave) % 100 < pct ? 'canary' : 'estavel';
}

/** Percentual gravado pela tela; zero quando o agente não está em canário. */
export function percentualDoCanario(config: Record<string, unknown>): number {
  const trafego = (config.canary as { traffic?: unknown } | undefined)?.traffic;
  return typeof trafego === 'number' && Number.isFinite(trafego) ? trafego : 0;
}

/**
 * Versão que atende este usuário. Nulo = usar o cadastro atual do agente: não há par
 * estável/canário no histórico para dividir.
 */
export function versaoDoUsuario(
  versoes: VersaoDoAgente[],
  userId: string | null,
  percentual: number,
): { faixa: 'estavel' | 'canary'; versao: VersaoDoAgente } | null {
  const ordenadas = versoes
    .filter((v): v is VersaoDoAgente & { version: number } => typeof v.version === 'number')
    .sort((a, b) => b.version - a.version);
  const quando = (v: VersaoDoAgente) => v.promoted_at ?? v.created_at ?? '';
  const promovida = ordenadas
    .filter((v) => v.environment === 'production' || v.promoted_at !== null)
    .sort((a, b) => quando(b).localeCompare(quando(a)));
  const estavel = promovida[0] ?? ordenadas[1];
  const canary = estavel && ordenadas.find((v) => v.version > (estavel.version as number));
  if (!estavel || !canary) return null;
  const faixa = faixaDoUsuario(userId, percentual);
  return { faixa, versao: faixa === 'canary' ? canary : estavel };
}
