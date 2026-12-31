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

/** Os tipos que `ia_credito_lancamento` aceita (`CHECK` da migration 20261215234500). */
export type LancamentoTipo =
  | 'renovacao_mensal'
  | 'venda'
  | 'estorno_venda'
  | 'consumo'
  | 'medicao'
  | 'credito_extra'
  | 'ajuste';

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
  por_sistema?: Record<string, number>;
  extrato?: CreditoLancamento[];
}

export interface CreditoRegra {
  id: string;
  carteira_ativa: boolean;
  /** Ligado: sem saldo ou sem vínculo com o DP, a chamada de IA é barrada. Desligado: só mede. */
  bloqueia?: boolean;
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
