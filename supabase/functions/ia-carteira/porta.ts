/**
 * O que a porta faz depois que a assinatura e o contrato foram conferidos. Sem nada do Deno, para o
 * teste do repositório rodar direto.
 */
export interface PedidoDaCarteira {
  acao: 'autorizar' | 'consumir';
  sistema: string;
  funcao: string;
  dp_colaborador_id?: string;
  email_corporativo?: string;
  rotina?: boolean;
  referencia: string;
  tokens_entrada?: number;
  tokens_saida?: number;
  modelo?: string;
}

interface Banco {
  rpc: (
    funcao: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
}

/** Por quanto tempo a última resposta continua valendo se o Fator X não responder. */
export const VALIDADE_SEGUNDOS = 900;

/**
 * IA_CARTEIRA_SEGREDOS = "zapp:segredo,gifts:segredo". Um segredo por sistema: quem tem o do Zapp não
 * consegue falar em nome do Gifts. O mesmo sistema duas vezes = troca de segredo sem parada.
 */
export function segredosDoSistema(valor: string | undefined, sistema: string): string[] {
  return (valor ?? '')
    .split(',')
    .map((par) => par.trim())
    .filter((par) => sistema !== '' && par.startsWith(`${sistema}:`))
    .map((par) => par.slice(sistema.length + 1).trim())
    .filter(Boolean);
}

/** Só para escolher o segredo. Nada mais do corpo é usado antes de a assinatura conferir. */
export function sistemaDeclarado(corpo: string): string {
  try {
    const sistema = (JSON.parse(corpo) as { sistema?: unknown } | null)?.sistema;
    return typeof sistema === 'string' && /^[a-z0-9_]{2,40}$/.test(sistema) ? sistema : '';
  } catch {
    return '';
  }
}

export async function atender(
  banco: Banco,
  p: PedidoDaCarteira,
): Promise<{ status: number; corpo: Record<string, unknown> }> {
  const quem = {
    p_sistema: p.sistema,
    p_funcao: p.funcao,
    p_dp_colaborador_id: p.dp_colaborador_id ?? null,
    p_email: p.email_corporativo ?? null,
    p_rotina: p.rotina === true,
  };
  const { data, error } =
    p.acao === 'autorizar'
      ? await banco.rpc('ia_creditos_autorizar', quem)
      : await banco.rpc('ia_creditos_registrar', {
          ...quem,
          p_referencia: p.referencia,
          p_tokens: (p.tokens_entrada ?? 0) + (p.tokens_saida ?? 0),
          p_modelo: p.modelo ?? null,
        });
  const r = data as Record<string, unknown> | null;
  const formato = p.acao === 'autorizar' ? r?.autorizado : r?.registrado;
  if (error || typeof formato !== 'boolean' || typeof r?.aplicavel !== 'boolean') {
    console.error('ia-carteira:', p.acao, error?.message ?? 'resposta fora do formato');
    return { status: 503, corpo: { error: 'carteira_indisponivel' } };
  }
  if (p.acao === 'consumir') {
    return {
      status: 200,
      corpo: {
        registrado: r!.registrado,
        motivo: r!.motivo ?? null,
        saldo_tokens: r!.saldo_tokens ?? null,
        // O saldo terminou nesta chamada ou antes: o sistema avisa a pessoa na própria tela.
        acabou: r!.acabou === true,
      },
    };
  }
  return {
    status: 200,
    corpo: {
      autorizado: r!.autorizado,
      aplicavel: r!.aplicavel,
      motivo: r!.motivo ?? null,
      saldo_tokens: r!.saldo_tokens ?? null,
      renovacao_em: r!.renovacao_em ?? null,
      provedor: r!.provedor ?? null,
      modelo: r!.modelo ?? null,
      validade_segundos: VALIDADE_SEGUNDOS,
    },
  };
}
