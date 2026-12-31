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
  // O mesmo 404 é "caminho não existe" em provedor de compatibilidade e "modelo não existe"
  // no nativo; só vira modelo retirado quando o corpo fala de modelo.
  if ((status === 404 || status === 400) && texto.includes('model')) return 'MODELO_RETIRADO';
  if (status === 404 && texto.includes('does not exist')) return 'MODELO_RETIRADO';
  return null;
}

/**
 * Lê o código HTTP da mensagem que `assertProviderOk` lança
 * (`<provedor> HTTP <status>: <corpo>`). Devolve null quando o erro não é do provedor
 * (rede, tempo esgotado, resposta ilegível): esses são passageiros e não geram aviso.
 */
export function statusDoErroDoProvedor(erro: unknown): { status: number; corpo: string } | null {
  const msg = erro instanceof Error ? erro.message : String(erro ?? '');
  const achado = /^[\w.-]+ HTTP (\d{3}):([\s\S]*)$/.exec(msg);
  if (!achado) return null;
  return { status: Number(achado[1]), corpo: achado[2].trim() };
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
export type CodigoPausavel = 'CHAVE_RECUSADA' | 'SEM_CREDITO' | 'CHAVE_AUSENTE' | 'MODELO_RETIRADO';

export interface PausaDeRotina {
  codigo: CodigoDeAviso;
  provedor: string;
  /** A rotina que pediu a chamada (nome do agendamento ou da fila). */
  rotina?: string | null;
  queueId?: string | null;
}

export interface ResultadoDaPausa {
  /** true quando esta chamada foi a que pausou (para o aviso não se repetir). */
  pausou: boolean;
  jaEstavaPausada: boolean;
}

/**
 * Etapa 450: erro permanente numa rotina manda PAUSAR, não tentar de novo.
 *
 * Sem isso, uma fila com modelo retirado repete a mesma chamada até acabar: no Singu foram
 * 19.569 chamadas contra um modelo que não existia mais (D240). Pausa aqui é desligar a
 * rotina (`is_active`/`status` no agendamento, `is_paused` na fila); a chamada de quem está
 * na tela não cai neste caminho.
 *
 * Nunca lança: se não der para pausar, devolve `pausou: false` e loga. A resposta ao
 * chamador da porta continua sendo o erro.
 */
export async function pausarRotinaSePermanente(
  admin: SupabaseClient,
  pausa: PausaDeRotina,
): Promise<ResultadoDaPausa> {
  const motivo = `${TITULO[pausa.codigo]} — ${pausa.provedor} (etapa 450)`;
  try {
    if (pausa.rotina) {
      const { data: agendamentos, error } = await admin
        .from('cron_schedules')
        .select('id, is_active')
        .eq('name', pausa.rotina)
        .eq('is_active', true);
      if (error) throw error;
      if (!agendamentos || agendamentos.length === 0) return { pausou: false, jaEstavaPausada: true };

      const { error: erroAtualiza } = await admin
        .from('cron_schedules')
        .update({ is_active: false, last_status: 'pausada_erro_permanente', updated_at: new Date().toISOString() })
        .eq('name', pausa.rotina)
        .eq('is_active', true);
      if (erroAtualiza) throw erroAtualiza;

      await admin.from('security_alerts').insert({
        category: 'ia_rotina_pausada',
        message: `A rotina "${pausa.rotina}" foi pausada: ${motivo}.`,
        severity: 'high',
        is_resolved: false,
        metadata: { codigo: pausa.codigo, provedor: pausa.provedor, rotina: pausa.rotina, etapa: '450' },
      });
      return { pausou: true, jaEstavaPausada: false };
    }

    if (pausa.queueId) {
      const { data: fila, error } = await admin
        .from('task_queues')
        .select('id, is_paused')
        .eq('id', pausa.queueId)
        .maybeSingle();
      if (error) throw error;
      if (!fila) return { pausou: false, jaEstavaPausada: false };
      if (fila.is_paused === true) return { pausou: false, jaEstavaPausada: true };

      const { error: erroAtualiza } = await admin
        .from('task_queues')
        .update({ is_paused: true })
        .eq('id', pausa.queueId)
        .eq('is_paused', false);
      if (erroAtualiza) throw erroAtualiza;

      await admin.from('security_alerts').insert({
        category: 'ia_rotina_pausada',
        message: `A fila ${pausa.queueId} foi pausada: ${motivo}.`,
        severity: 'high',
        is_resolved: false,
        metadata: { codigo: pausa.codigo, provedor: pausa.provedor, queue_id: pausa.queueId, etapa: '450' },
      });
      return { pausou: true, jaEstavaPausada: false };
    }

    return { pausou: false, jaEstavaPausada: false };
  } catch (e) {
    console.error('[avisoDeProvedor] nao consegui pausar a rotina', pausa.rotina ?? pausa.queueId, e instanceof Error ? e.message : e);
    return { pausou: false, jaEstavaPausada: false };
  }
}

// ─── Etapa 447: teste diário das chaves ────────────────────────────────────────

export interface ChaveDeProvedor {
  provedor: string;
  chave: string | null | undefined;
  /** Quando o próprio provedor responde o teste; nulo nos que não têm rota barata. */
  testar?: (chave: string) => Promise<{ status: number; corpo: string }>;
}

export interface ResultadoDoTeste {
  provedor: string;
  codigo: CodigoDeAviso | null;
  status: number | null;
}

/**
 * Testa cada chave todo dia (etapa 447): falta, recusa, sem crédito ou modelo retirado
 * abrem o aviso do gestor no mesmo dia. Devolve o resultado de cada provedor para o log do
 * agendador; o aviso é aberto aqui com `avisarGestorDeProvedor` (uma vez por dia).
 */
export async function testarChavesDosProvedores(
  admin: SupabaseClient,
  chaves: ChaveDeProvedor[],
): Promise<ResultadoDoTeste[]> {
  const resultados: ResultadoDoTeste[] = [];

  for (const item of chaves) {
    let codigo: CodigoDeAviso | null = null;
    let status: number | null = null;

    if (!item.chave) {
      codigo = 'CHAVE_AUSENTE';
    } else if (item.testar) {
      try {
        const resposta = await item.testar(item.chave);
        status = resposta.status;
        codigo = resposta.status >= 200 && resposta.status < 300
          ? null
          : erroPermanenteDoProvedor(resposta.status, resposta.corpo);
      } catch (e) {
        console.error('[testeDeChaves] falhou a chamada de teste', item.provedor, e instanceof Error ? e.message : e);
      }
    }

    if (codigo) {
      await avisarGestorDeProvedor(admin, {
        codigo,
        provedor: item.provedor,
        contornado: false,
        detalhe: `Teste diário das chaves (etapa 447)${status ? ` — HTTP ${status}` : ''}.`,
      });
    }
    resultados.push({ provedor: item.provedor, codigo, status });
  }

  return resultados;
}