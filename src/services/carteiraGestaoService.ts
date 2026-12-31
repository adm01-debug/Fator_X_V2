/**
 * Gestão da carteira de IA: quem é gestor e ajuste manual de saldo.
 *
 * O banco já trazia as duas funções e o painel já devolvia `papeis`/`meus_papeis`
 * (migration 20261229100000), mas nenhuma tela as usava: sem conceder o papel
 * `gestor_ti`, aprovar pedido, salvar regra e ajustar saldo recusam todo mundo.
 */
import { rpcCall } from '@/lib/supabaseExtended';

export type PapelDaCarteira = 'gestor_ti' | 'gestor_venda';

export interface PapelConcedido {
  email: string | null;
  papel: PapelDaCarteira;
  concedido_em: string;
  motivo: string;
  revogado_em: string | null;
}

/** Campos do retorno de `ia_creditos_painel` que só esta gestão usa. */
export interface GestaoDoPainel {
  meus_papeis?: { gestor_ti: boolean; gestor_venda: boolean; concede_papel: boolean };
  papeis?: PapelConcedido[];
}

/** As recusas do banco dizem o motivo ("outra pessoa precisa ajustar…"): só tira o nome da função. */
export function mensagemDaRecusa(error: { message?: string }): string {
  return (error.message ?? '').replace(/^ia_\w+:\s*/, '').trim() || 'Falha na carteira de IA.';
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpcCall(fn, args);
  if (error) throw new Error(mensagemDaRecusa(error));
  return data as T;
}

export const definirPapel = (v: {
  email: string;
  papel: PapelDaCarteira;
  conceder: boolean;
  motivo: string;
}) =>
  rpc<{ papel_id: string | null; mudou: boolean }>('ia_creditos_definir_papel', {
    p_email: v.email.trim(),
    p_papel: v.papel,
    p_conceder: v.conceder,
    p_motivo: v.motivo.trim(),
  });

/** `referencia` identifica o ajuste: repetir a mesma referência não lança duas vezes. */
export const ajustarSaldo = (v: {
  dpColaboradorId: string;
  tokens: number;
  motivo: string;
  referencia: string;
}) =>
  rpc<{ ajustado: number; ja_feito: boolean; saldo_tokens: number | null }>('ia_creditos_ajustar', {
    p_dp_colaborador_id: v.dpColaboradorId,
    p_tokens: v.tokens,
    p_motivo: v.motivo.trim(),
    p_referencia: v.referencia,
  });
