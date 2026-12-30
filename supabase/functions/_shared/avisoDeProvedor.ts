/**
 * Etapas 446, 447 e 450 do plano de IA: a porta avisa o gestor de TI quando uma chave de
 * provedor e recusada, fica sem credito, some, ou quando o modelo configurado e retirado.
 *
 * Por que existe: no Gifts, uma chave invalida parou 13 funcoes por cinco meses sem ninguem
 * ser avisado (D236); no Singu, 19.569 chamadas foram feitas contra um modelo retirado entre
 * 07/12 e 21/12 (D240). O aviso e o que quebra esse silencio.
 *
 * Onde ele aparece: `alerts` (severidade `critical`, titulo com o codigo) e `security_alerts`
 * (categoria `ia_provedor`), as duas tabelas que o painel de saude e os avisos de seguranca
 * ja leem. Nao ha tabela nova: o aviso e o mesmo tipo de objeto que os outros alertas.
 *
 * Uma vez por dia e por (codigo, provedor): a porta esta no caminho de toda chamada de IA e
 * um provedor fora do ar geraria um aviso por requisicao. O registro do dia fica no proprio
 * alerta -- se existe um com o mesmo titulo aberto nas ultimas 24 h, nao cria outro.
 *
 * NUNCA loga nem grava a chave: o texto do alerta e o codigo do erro + o nome do provedor.
 */

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

export type CodigoDeAviso =
  | 'CHAVE_RECUSADA'
  | 'SEM_CREDITO'
  | 'CHAVE_AUSENTE'
  | 'MODELO_RETIRADO';

const TITULO: Record<CodigoDeAviso, string> = {
  CHAVE_RECUSADA: 'Chave de provedor de IA recusada',
  SEM_CREDITO: 'Provedor de IA sem crédito',
  CHAVE_AUSENTE: 'Chave de provedor de IA ausente',
  MODELO_RETIRADO: 'Modelo de IA retirado pelo provedor',
};

/** Frase para o gestor: o que aconteceu e o que fazer. */
const ACAO: Record<CodigoDeAviso, string> = {
  CHAVE_RECUSADA:
    'A porta está usando a reserva. Troque a chave do provedor no cofre; até lá o tráfego depende da reserva.',
  SEM_CREDITO:
    'O provedor recusou por falta de crédito. Recarregue a conta; a porta tenta a reserva enquanto isso.',
  CHAVE_AUSENTE: 'Nenhuma chave configurada para este provedor. Configure uma no cofre.',
  MODELO_RETIRADO: 'O provedor não reconhece mais o modelo configurado. Aponte a porta para um modelo em vigor.',
};

/** Códigos HTTP do provedor que significam "não adianta tentar de novo". */
export function erroPermanenteDoProvedor(status: number, corpo?: string | null): CodigoDeAviso | null {
  const texto = (corpo ?? '').toLowerCase();
  if (status === 401 || status === 403) return 'CHAVE_RECUSADA';
  if (status === 402 || texto.includes('insufficient') || texto.includes('quota')) return 'SEM_CREDITO';
  if (status === 404 || (status === 400 && (texto.includes('model') || texto.includes('does not exist')))) {
    return 'MODELO_RETIRADO';
  }
  return null;
}

export interface AvisoDeProvedor {
  codigo: CodigoDeAviso;
  provedor: string;
  /** true quando a chamada seguiu pela reserva ou pelo próximo elo da cadeia. */
  contornado?: boolean;
  detalhe?: string;
}

/**
 * Abre o aviso para o gestor, uma vez por dia por (código, provedor).
 * Nunca lança: a porta não pode falhar por causa do aviso -- devolve false e loga o motivo.
 */
export async function avisarGestorDeProvedor(
  admin: SupabaseClient,
  aviso: AvisoDeProvedor,
): Promise<boolean> {
  const titulo = `${TITULO[aviso.codigo]} — ${aviso.provedor}`;
  try {
    const desde = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: existente, error: erroLeitura } = await admin
      .from('alerts')
      .select('id')
      .eq('title', titulo)
      .gte('created_at', desde)
      .limit(1);
    if (erroLeitura) throw erroLeitura;
    if (existente && existente.length > 0) return false;

    const mensagem = [
      aviso.contornado
        ? `O provedor ${aviso.provedor} recusou a chamada e a porta seguiu pela reserva.`
        : `O provedor ${aviso.provedor} recusou a chamada e não havia reserva: a chamada não foi atendida.`,
      ACAO[aviso.codigo],
      aviso.detalhe,
    ]
      .filter(Boolean)
      .join(' ');

    const { error: erroAlerta } = await admin.from('alerts').insert({
      title: titulo,
      message: mensagem,
      severity: 'critical',
      is_resolved: false,
    });
    if (erroAlerta) throw erroAlerta;

    const { error: erroSeguranca } = await admin.from('security_alerts').insert({
      category: 'ia_provedor',
      message: mensagem,
      severity: 'critical',
      is_resolved: false,
      metadata: {
        codigo: aviso.codigo,
        provedor: aviso.provedor,
        contornado: aviso.contornado === true,
        etapa: '446/447/450',
      },
    });
    if (erroSeguranca) throw erroSeguranca;

    return true;
  } catch (e) {
    console.error('[avisoDeProvedor] falhou', aviso.codigo, aviso.provedor, e instanceof Error ? e.message : e);
    return false;
  }
}
