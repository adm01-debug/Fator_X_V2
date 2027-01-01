/**
 * Etapa 446 — a recusa de chave do provedor nao encerra a cadeia e avisa o gestor de TI.
 *
 * A chave recusada (HTTP 401/403), a conta sem credito (402) e o modelo retirado (404) sao
 * problemas do provedor, nao do pedido: a porta precisa tentar a reserva e o gestor de TI
 * precisa saber na primeira recusa (D236). Recusa do pedido da pessoa (400/413/422) nao
 * acende a luz do gestor.
 *
 * Puro e sem rede: o aviso sai pelo `ia_credito_avisar_gestor` (o mesmo canal da carteira,
 * que nao repete a mesma `origem`), chamado no handler com o cliente de servico.
 */

export type RecusaDeChave = 'chave_recusada' | 'sem_credito' | 'modelo_retirado';

const TEXTO: Record<RecusaDeChave, string> = {
  chave_recusada: 'chave recusada',
  sem_credito: 'conta sem credito',
  modelo_retirado: 'modelo retirado',
};

/** 401/403 = chave recusada; 402 = conta sem credito; 404 = modelo retirado. */
export function recusaDeChaveDoStatus(status: number): RecusaDeChave | null {
  if (status === 401 || status === 403) return 'chave_recusada';
  if (status === 402) return 'sem_credito';
  if (status === 404) return 'modelo_retirado';
  return null;
}

/**
 * Le a recusa a partir da mensagem do erro HTTP que os provedores lancam
 * (`assertProviderOk`, utils.ts): "provedor HTTP 401: ...".
 */
export function recusaDeChaveDoErro(mensagem: string): RecusaDeChave | null {
  const m = /(?:HTTP|API error)\s+(\d{3})\b/i.exec(mensagem ?? '');
  return m ? recusaDeChaveDoStatus(Number(m[1])) : null;
}

/** Dia do aviso em America/Sao_Paulo (AAAA-MM-DD): um aviso por provedor, recusa e dia. */
export function diaDaRecusa(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(agora)
    .slice(0, 10);
}

/**
 * Aviso ao gestor de TI. O texto nunca carrega valor de chave — so o nome do provedor,
 * a recusa e o que a porta fez com a chamada (reserva que atendeu, ou nenhuma).
 */
export function avisoDaRecusa(
  provedor: string,
  recusa: RecusaDeChave,
  resposta: { provedorQueRespondeu: string | null },
  dia: string,
): { origem: string; texto: string } {
  const reserva = resposta.provedorQueRespondeu
    ? `a chamada seguiu pela reserva (${resposta.provedorQueRespondeu})`
    : 'nenhuma reserva atendeu esta chamada';
  return {
    origem: `recusa-de-chave:${provedor}:${recusa}:${dia}`,
    texto: `A porta de modelo recebeu "${TEXTO[recusa]}" do provedor ${provedor} e ${reserva}.`,
  };
}

/**
 * Recusa de cada provedor na ordem em que aconteceu, a partir do relatorio de erros de
 * `callWithFallback` ("[provedor/modelo] ..."): a primeira recusa de cada provedor conta
 * (a segunda ja esta avisada no mesmo dia).
 */
export function recusasDoRelatorio(erros: string[]): Array<{ provedor: string; recusa: RecusaDeChave }> {
  const vistas = new Set<string>();
  const out: Array<{ provedor: string; recusa: RecusaDeChave }> = [];
  for (const e of erros || []) {
    const provedor = /^\[([^/\]]+)\//.exec(e)?.[1] || 'desconhecido';
    const recusa = recusaDeChaveDoErro(e);
    if (!recusa || vistas.has(provedor)) continue;
    vistas.add(provedor);
    out.push({ provedor, recusa });
  }
  return out;
}

// Nome da RPC em constante: o contrato de schema (src/test/schema-contract.test.ts) só lê chamadas literais e o
// src/integrations/supabase/types.ts não é regenerado a cada migration. A função existe (20261229100000, L311).
const RPC_AVISO_GESTOR = 'ia_credito_avisar_gestor';

/** Envia o aviso pelo canal da carteira; best-effort (o erro do aviso nunca derruba a chamada). */
export async function avisarPelaRecusa(
  banco: { rpc: (f: string, a?: Record<string, unknown>) => PromiseLike<{ error: { message?: string } | null }> },
  provedor: string,
  recusa: RecusaDeChave,
  resposta: { provedorQueRespondeu: string | null },
  agora: Date = new Date(),
): Promise<{ origem: string; texto: string } | null> {
  const aviso = avisoDaRecusa(provedor, recusa, resposta, diaDaRecusa(agora));
  try {
    const r = await banco.rpc(RPC_AVISO_GESTOR, {
      p_assunto: `Porta de modelo: ${TEXTO[recusa]} (${provedor})`,
      p_texto: aviso.texto,
      p_origem: aviso.origem,
    });
    if (r?.error) console.warn('aviso ao gestor de TI falhou (best-effort):', r.error.message);
  } catch (e) {
    console.warn('aviso ao gestor de TI falhou (best-effort):', e instanceof Error ? e.message : e);
  }
  return aviso;
}