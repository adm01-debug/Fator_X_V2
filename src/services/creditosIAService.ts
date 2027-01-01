/**
 * creditosIAService — carteira de créditos de IA por colaborador.
 *
 * O dono do colaborador e do cargo e o Departamento Pessoal: aqui so se le o
 * vinculo ja sincronizado por evento (`colaborador.criado`). Saldo, extrato,
 * cotas e pedidos vem das funcoes `ia_creditos_*` (migration
 * 20261215234500_ia_creditos_carteira.sql).
 *
 * Enquanto a migration nao estiver aplicada, as funcoes nao existem e o
 * PostgREST responde PGRST202: a UI mostra "recurso indisponivel" em vez de
 * erro, porque nesse estado o llm-gateway tambem segue sem carteira.
 */
import { rpcCall } from '@/lib/supabaseExtended';

export const CARTEIRA_AUSENTE = 'carteira_ausente';

export type LancamentoTipo =
  'renovacao_mensal' | 'venda' | 'estorno_venda' | 'consumo' | 'credito_extra' | 'ajuste' | 'medicao';

export interface CreditoLancamento {
  tipo: LancamentoTipo;
  tokens: number;
  quando: string;
  sistema: string | null;
  funcao: string | null;
  modelo: string | null;
  referencia: string | null;
}

export interface MeusCreditos {
  vinculado: boolean;
  motivo?: string;
  carteira_ativa?: boolean;
  bloqueia?: boolean;
  dp_colaborador_id?: string;
  cargo?: string | null;
  email_corporativo?: string | null;
  saldo_tokens?: number;
  cota_mensal?: number;
  gasto_mes?: number;
  competencia?: string;
  renovacao_em?: string;
  provedor?: string | null;
  modelo?: string | null;
  teto_acumulo_tokens?: number | null;
  regra_criado_em?: string;
  cota_por_cargo?: Record<string, number>;
  venda_x_reais?: number;
  venda_closer_tokens?: number;
  venda_sdr_tokens?: number;
  por_sistema?: Record<string, number>;
  extrato?: CreditoLancamento[];
  renovacao?: RenovacaoResumo;
  regra?: CreditoRegra;
}

export interface RenovacaoResumo {
  carteira_ativa: boolean;
  bloqueia: boolean;
  cota_padrao: number;
  acumula: boolean;
}

export interface CreditoRegra {
  id: string;
  carteira_ativa: boolean;
  cota_mensal_padrao_tokens: number;
  cota_por_cargo: Record<string, number>;
  excecoes: Record<string, number>;
  venda_x_reais: number;
  venda_closer_tokens: number;
  venda_sdr_tokens: number;
  provedor: string | null;
  modelo: string | null;
  teto_acumulo_tokens: number | null;
  criado_em: string;
  motivo?: string | null;
}

export interface PainelColaborador {
  dp_colaborador_id: string;
  email: string | null;
  cargo: string | null;
  ativo: boolean;
  vinculado: boolean;
  cota: number;
  saldo: number;
  gasto_mes: number;
}

export interface PedidoExtra {
  id: string | null;
  dp_colaborador_id?: string;
  email?: string | null;
  tokens?: number;
  motivo?: string | null;
  situacao: 'pendente' | 'aprovado' | 'recusado' | 'nenhum';
  criado_em: string;
  decidido_em?: string | null;
  decisao_motivo?: string | null;
}

export interface PainelCreditos {
  regra: CreditoRegra;
  competencia: string;
  colaboradores: PainelColaborador[];
  pedidos: PedidoExtra[];
  historico_regras: CreditoRegra[];
}

/** PGRST202 = funcao inexistente no schema cache (migration ainda nao aplicada). */
function ehAusente(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST202' ||
    /could not find the function|does not exist/i.test(error.message ?? '')
  );
}

function traduzErro(error: { code?: string; message?: string }): Error {
  if (error.code === '42501') return new Error('Você não tem permissão para esta ação.');
  return new Error(error.message ?? 'Falha ao consultar a carteira de créditos.');
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpcCall(fn, args ?? {});
  if (error) {
    if (ehAusente(error)) throw new Error(CARTEIRA_AUSENTE);
    throw traduzErro(error);
  }
  return data as T;
}

export const creditosIAService = {
  meuPainel: () => rpc<MeusCreditos>('ia_creditos_meus'),

  pedirExtra: (tokens: number, motivo: string) =>
    rpc<string>('ia_creditos_pedir_extra', { p_tokens: tokens, p_motivo: motivo }),

  painelAdmin: () => rpc<PainelCreditos>('ia_creditos_painel'),

  decidirPedido: (pedidoId: string, aprovar: boolean, motivo?: string) =>
    rpc<Record<string, unknown>>('ia_creditos_decidir_pedido', {
      p_pedido_id: pedidoId,
      p_aprovar: aprovar,
      p_motivo: motivo ?? null,
    }),

  salvarRegra: (regra: Record<string, unknown>) =>
    rpc<{ regra_id: string; sua_cota_mantida?: boolean }>('ia_creditos_salvar_regra', {
      p_regra: regra,
    }),
};

export type CreditosIAService = typeof creditosIAService;

export interface LinhaRegra {
  /** Chave estável para a lista; não é o tipo do lançamento. */
  chave: string;
  /** Nome que o colaborador vê no extrato. */
  rotulo: string;
  /** O que a regra faz, na decisão do dono de 14/12 e 15/12. */
  texto: string;
  /** Quando a regra vale, em uma frase para o colaborador. */
  quando: string;
}

/** O que a tela precisa ler da regra vigente: o retorno de `ia_creditos_meus` ou a linha de `ia_credito_regra`. */
export type RegraParaTela = {
  carteira_ativa?: boolean;
  bloqueia?: boolean;
  cota_mensal_padrao_tokens?: number | null;
  teto_acumulo_tokens?: number | null;
  venda_x_reais?: number | null;
  venda_closer_tokens?: number | null;
  venda_sdr_tokens?: number | null;
};

/**
 * Traduz a regra vigente (ultima linha de `ia_credito_regra`) e a decisao do
 * dono para o que o colaborador le na tela. Os valores saem sempre de `regra`;
 * nenhum numero fica escrito aqui.
 */
export function regrasDaCarteira(regra: RegraParaTela | null | undefined): LinhaRegra[] {
  const ativa = regra?.carteira_ativa === true;
  const bloqueia = regra?.bloqueia === true;
  const cota = Number(regra?.cota_mensal_padrao_tokens ?? 0);
  const teto = regra?.teto_acumulo_tokens ?? null;
  const xReais = Number(regra?.venda_x_reais ?? 0);
  const closer = Number(regra?.venda_closer_tokens ?? 0);
  const sdr = Number(regra?.venda_sdr_tokens ?? 0);

  const linhas: LinhaRegra[] = [
    {
      chave: 'renovacao_mensal',
      rotulo: 'Renovação mensal',
      texto: ativa
        ? (cota > 0
            ? `Todo dia 1º entra a cota do seu cargo: ${cota.toLocaleString('pt-BR')} tokens no padrão, ou o valor do cargo, se houver.`
            : 'Todo dia 1º entra a cota do seu cargo. O valor padrão ainda não foi definido pelo Coordenador de TI.') +
          (bloqueia
            ? ' A renovação nunca diminui o saldo.'
            : ' A carteira está medindo: o consumo é registrado, mas nada bloqueia o uso de IA.')
        : 'A carteira está desligada pelo Coordenador de TI: o consumo é registrado, mas nada bloqueia o uso de IA.',
      quando: 'Quando é dia 1º e você tem vínculo com o Departamento Pessoal.',
    },
    {
      chave: 'acumulo',
      rotulo: 'Acúmulo',
      texto:
        teto === null
          ? 'O que sobra no fim do mês acumula para os meses seguintes. Não há teto de acúmulo ligado.'
          : `O que sobra no fim do mês acumula, até o teto de ${teto.toLocaleString('pt-BR')} tokens. A renovação nunca diminui o saldo.`,
      quando: 'Na virada do ciclo, sobre o saldo dos lançamentos anteriores.',
    },
    {
      chave: 'consumo',
      rotulo: 'Consumo',
      texto: ativa
        ? (bloqueia
            ? 'Cada uso de IA debita os tokens gastos na chamada. Com o saldo zerado, o agente para de responder e você pode pedir mais crédito.'
            : 'Cada uso de IA é registrado com os tokens gastos. A carteira está medindo, então ainda nada é bloqueado.')
        : 'Cada uso de IA é registrado com os tokens gastos, só para você ver onde gastou.',
      quando: 'A cada chamada de IA que usar o seu vínculo.',
    },
    {
      chave: 'venda',
      rotulo: 'Crédito de venda',
      texto:
        xReais > 0 && (closer > 0 || sdr > 0)
          ? `A cada R$ ${xReais.toLocaleString('pt-BR')} vendidos, o closer recebe ${closer.toLocaleString('pt-BR')} tokens e o SDR de origem recebe ${sdr.toLocaleString('pt-BR')}.`
          : 'A régua de venda ainda não foi definida pelo Coordenador de TI e pelo Comercial. Até lá, venda não gera crédito.',
      quando: 'Quando o pedido é formalizado no Champions, para o closer e o SDR da venda.',
    },
    {
      chave: 'estorno',
      rotulo: 'Estorno',
      texto:
        'Se o pedido for cancelado, os tokens da venda são retirados do saldo. O que já foi gasto não vira dívida: só sai o que ainda existe.',
      quando: 'Quando chega o cancelamento do pedido.',
    },
  ];
  return linhas;
}
