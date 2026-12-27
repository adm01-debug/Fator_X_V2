/**
 * Carteira de tokens de IA por colaborador: o único arquivo do gateway que fala com ela.
 *
 * A regra mora no banco (migration 20261229100000). Aqui só se pergunta antes, se registra depois e
 * se aplica o provedor e o modelo que o gestor de TI escolheu na tela.
 *
 * O banco responde só ao servidor: quem chama passa o cliente de serviço, e não o da sessão da pessoa.
 */
import {
  AI_API_KEY_ENV,
  HERMES_API_KEY_ENV,
  OPENROUTER_API_KEY_ENV,
} from '../_shared/ai-provider.ts';

const SISTEMA = 'fator_x';

type RespostaRpc = { data: unknown; error: { code?: string; message?: string } | null };
/** O pedaço do cliente do Supabase que este arquivo usa; o teste passa um de mentira. */
export interface BancoDaCarteira {
  rpc: (funcao: string, args?: Record<string, unknown>) => PromiseLike<RespostaRpc>;
}

/** Quem pediu. Sem pessoa (servidor chamando servidor) conta na carteira da rotina `funcao`. */
export interface QuemPediu {
  userId: string | null | undefined;
  funcao: string;
}

export interface RespostaDaCarteira {
  aplicavel: boolean;
  autorizado: boolean;
  motivo?: string;
  saldo_tokens?: number;
  renovacao_em?: string;
  provedor?: string | null;
  modelo?: string | null;
}

export interface Conferencia {
  allowed: boolean;
  reason?: string;
  carteira?: RespostaDaCarteira;
}

export interface EloDeProvedor {
  apiKey: string;
  provider: string;
  model: string;
  priority: number;
}

/** Antes da chamada. Erro na conferência bloqueia: não se gasta o que não se conseguiu conferir. */
export async function conferirCarteira(
  banco: BancoDaCarteira,
  quem: QuemPediu,
): Promise<Conferencia> {
  try {
    const { data, error } = await banco.rpc('ia_creditos_autorizar', {
      p_sistema: SISTEMA,
      p_funcao: quem.funcao,
      p_user_id: quem.userId ?? null,
      p_rotina: !quem.userId,
    });
    if (error) {
      // Migration ainda não aplicada: não há carteira, e isso não pode cortar a IA de todo mundo.
      if (error.code === 'PGRST202') return { allowed: true };
      console.error('Carteira de IA indisponível:', error.message);
      return { allowed: false, reason: 'carteira_indisponivel' };
    }
    const carteira = data as RespostaDaCarteira | null;
    if (typeof carteira?.autorizado !== 'boolean') {
      console.error('Carteira de IA respondeu fora do formato');
      return { allowed: false, reason: 'carteira_indisponivel' };
    }
    return carteira.autorizado
      ? { allowed: true, carteira }
      : { allowed: false, reason: carteira.motivo ?? 'sem_credito', carteira };
  } catch (e) {
    console.error('Carteira de IA falhou:', e instanceof Error ? e.message : e);
    return { allowed: false, reason: 'carteira_indisponivel' };
  }
}

/**
 * Depois da resposta, com os tokens reais. A referência nasce aqui, no servidor.
 */
export async function registrarNaCarteira(
  banco: BancoDaCarteira,
  quem: QuemPediu,
  uso: { tokens: number; modelo: string; agentId?: string | null; custoUsd?: number | null },
): Promise<void> {
  if (!(uso.tokens > 0)) return;
  try {
    const { error } = await banco.rpc('ia_creditos_registrar', {
      p_sistema: SISTEMA,
      p_funcao: quem.funcao,
      p_referencia: crypto.randomUUID(),
      p_tokens: Math.trunc(uso.tokens),
      p_user_id: quem.userId ?? null,
      p_rotina: !quem.userId,
      p_modelo: uso.modelo,
      p_agente_id: uso.agentId ?? null,
      p_custo_usd: uso.custoUsd ?? null,
    });
    if (error && error.code !== 'PGRST202') {
      console.error('Carteira de IA: consumo não registrado:', error.message);
    }
  } catch (e) {
    console.error('Carteira de IA: consumo não registrado:', e instanceof Error ? e.message : e);
  }
}

/** Chave da plataforma de cada provedor que a tela aceita. */
const CHAVE_DA_PLATAFORMA: Record<string, string> = {
  deepseek: AI_API_KEY_ENV,
  openrouter: OPENROUTER_API_KEY_ENV,
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  google: 'GOOGLE_AI_API_KEY',
  huggingface: 'HF_API_TOKEN',
  hermes: HERMES_API_KEY_ENV,
};

/**
 * Põe na frente da cadeia o provedor e o modelo escolhidos pelo gestor de TI. A cadeia de sempre
 * continua atrás, como reserva. Sem escolha, nada muda.
 *
 * A chave é a que o próprio cliente cadastrou para aquele provedor, se já estiver na cadeia; senão,
 * a da plataforma. Sem nenhuma das duas a escolha não tem como valer, e isso vai para o log.
 */
export function aplicarEscolha<T extends EloDeProvedor>(
  cadeia: T[],
  carteira: RespostaDaCarteira | undefined,
  lerEnv: (nome: string) => string | undefined = (nome) => Deno.env.get(nome),
): Array<T | EloDeProvedor> {
  const provedor = carteira?.provedor;
  const modelo = carteira?.modelo;
  if (!provedor || !modelo) return cadeia;

  const apiKey =
    cadeia.find((elo) => elo.provider === provedor)?.apiKey ??
    lerEnv(CHAVE_DA_PLATAFORMA[provedor] ?? '');
  if (!apiKey) {
    console.error(
      JSON.stringify({
        event: 'escolha_de_ia_sem_chave',
        provider: provedor,
        model: modelo,
        detail: 'provedor escolhido na tela não tem chave configurada; segue a cadeia padrão',
      }),
    );
    return cadeia;
  }
  return [
    { apiKey, provider: provedor, model: modelo, priority: 0 },
    ...cadeia.filter((elo) => elo.provider !== provedor || elo.model !== modelo),
  ];
}
