/**
 * Preferências da matriz de notificações (Settings › Notificações).
 *
 * Antes a matriz era gravada e ninguém lia: a pessoa desligava um aviso e ele
 * continuava chegando. Aqui ficam as chaves, o padrão e a leitura com cache curto
 * usada por quem dispara o aviso.
 */
import { logger } from '@/lib/logger';
import { getUserFilters as carregarFiltros } from '@/services/userFilterPreferencesService';

export const ESCOPO_NOTIFICACOES = 'notification_matrix';

export const PADRAO_NOTIFICACOES = {
  email: true,
  errors: true,
  billing: false,
  weekly: true,
  slack: true,
  webhooks: false,
} as const;

export type ChaveNotificacao = keyof typeof PADRAO_NOTIFICACOES;

/** Evento do sistema → chave da matriz que o controla. */
export const EVENTO_PARA_CHAVE: Record<string, ChaveNotificacao> = {
  'agent.error': 'errors',
  'agent.failed': 'errors',
  'agent.deploy': 'webhooks',
  'agent.status': 'webhooks',
  'eval.completed': 'email',
  'billing.invoice': 'billing',
  'billing.overdue': 'billing',
  'report.weekly': 'weekly',
  'alert.slack': 'slack',
};

const TTL_MS = 60_000;
let cache: { em: number; valores: Record<ChaveNotificacao, boolean> } | null = null;
const ouvintes = new Set<(v: Record<ChaveNotificacao, boolean>) => void>();

/** Junta o que veio do banco com o padrão, ignorando chave desconhecida. */
export function normalizarNotificacoes(salvo: unknown): Record<ChaveNotificacao, boolean> {
  const resultado: Record<ChaveNotificacao, boolean> = { ...PADRAO_NOTIFICACOES };
  if (salvo && typeof salvo === 'object') {
    for (const chave of Object.keys(PADRAO_NOTIFICACOES) as ChaveNotificacao[]) {
      const valor = (salvo as Record<string, unknown>)[chave];
      if (typeof valor === 'boolean') resultado[chave] = valor;
    }
  }
  return resultado;
}

/** O aviso deve aparecer? Evento sem chave mapeada sempre aparece. */
export function avisoPermitido(
  evento: string,
  valores: Record<ChaveNotificacao, boolean> | null | undefined,
): boolean {
  const chave = EVENTO_PARA_CHAVE[evento];
  if (!chave) return true;
  return (valores ?? PADRAO_NOTIFICACOES)[chave] !== false;
}

/**
 * Matriz salva, lançando se não der para ler. É a leitura da tela que edita: ela
 * não pode mostrar (nem regravar) o padrão como se fosse a escolha da pessoa.
 */
export async function lerNotificacoes(forcar = false): Promise<Record<ChaveNotificacao, boolean>> {
  if (!forcar && cache && Date.now() - cache.em < TTL_MS) return cache.valores;
  const salvo = await carregarFiltros<Record<string, unknown>>(ESCOPO_NOTIFICACOES, {
    lancarErro: true,
  });
  const valores = normalizarNotificacoes(salvo);
  cache = { em: Date.now(), valores };
  ouvintes.forEach((f) => f(valores));
  return valores;
}

/**
 * Leitura de quem dispara o aviso (cache curto para não consultar a cada um). Se
 * falhar, vale a última matriz lida; sem nenhuma, o padrão, sem guardá-lo no cache.
 */
export async function carregarNotificacoes(
  forcar = false,
): Promise<Record<ChaveNotificacao, boolean>> {
  try {
    return await lerNotificacoes(forcar);
  } catch (err) {
    logger.warn('[notificacoes] falha ao ler preferências', err);
    return cache?.valores ?? { ...PADRAO_NOTIFICACOES };
  }
}

/** Quem grava a matriz avisa aqui para o cache não ficar defasado. */
export function notificarMudanca(valores: Record<ChaveNotificacao, boolean>): void {
  cache = { em: Date.now(), valores };
  ouvintes.forEach((f) => f(valores));
}

export function observarNotificacoes(
  f: (v: Record<ChaveNotificacao, boolean>) => void,
): () => void {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
}

export function limparCacheNotificacoes(): void {
  cache = null;
}
