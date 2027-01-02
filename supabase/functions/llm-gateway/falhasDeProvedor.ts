/**
 * Etapas 446 e 450: chave recusada nao encerra a cadeia, e erro permanente pausa a rotina.
 *
 * Medido em 31/12/2026: o Gifts ficou com 13 funcoes paradas cinco meses por uma chave
 * invalida sem ninguem ser avisado (D236), e no Singu 19.569 chamadas foram feitas contra
 * um modelo retirado entre 07/12 e 21/12 (D240). A cadeia de provedores ja cai para a
 * reserva (o `continue` do streaming e o `catch` do `callWithFallback`); o que faltava era
 * separar erro PERMANENTE de queda passageira, avisar o gestor de TI e mandar a rotina pausar
 * em vez de tentar de novo.
 *
 * Nao fala com o banco: recebe um `Avisador`, que o index entrega ligado ao RPC
 * `ia_credito_avisar_gestor` (o mesmo canal da carteira, com aviso repetido por `origem`).
 */

/** O minimo que um erro de provedor deve carregar para ser classificado. */
export interface ErroDeProvedor {
  status?: number;
  mensagem: string;
  provedor: string;
}

/**
 * `chave_recusada`  ? a chave nao vale mais (revogada, errada, sem permissao);
 * `sem_credito`     ? a conta do provedor acabou o saldo ou o limite;
 * `modelo_retirado` ? o provedor tirou o modelo do ar para aquela conta;
 * `null`            ? queda passageira (rede, 5xx, 429) ? continua tentando, como sempre.
 */
export type TipoDeFalhaPermanente = 'chave_recusada' | 'sem_credito' | 'modelo_retirado' | null;

/** Codigos de erro do formato OpenAI/Anthropic que dizem "nao adianta repetir". */
const CODIGOS_PERMANENTES: Array<[RegExp, Exclude<TipoDeFalhaPermanente, null>]> = [
  [/invalid_api_key|incorrect_api_key|authentication_error|api key not valid|invalid[_ ]x-api-key/i,
    'chave_recusada'],
  [/insufficient_quota|credit balance is too low|billing_hard_limit|exceeded your current quota/i,
    'sem_credito'],
  [/model_not_found|does not exist|decommissioned|no longer supported|model.*retired|is not a valid model/i,
    'modelo_retirado'],
];

/**
 * Le o status HTTP e o corpo devolvido pelo provedor. O status sozinho engana: 401 e 403
 * tambem aparecem por chave expirada E por modelo nao liberado na conta, e o corpo e quem diz
 * qual dos dois. Sem corpo, o status decide.
 */
export function classificarFalha(
  provedor: string,
  status: number | undefined,
  corpo: string,
): TipoDeFalhaPermanente {
  const texto = corpo || '';
  if (status === 402) return 'sem_credito';
  for (const [padrao, tipo] of CODIGOS_PERMANENTES) {
    if (padrao.test(texto)) return tipo;
  }
  if (status === 401) return 'chave_recusada';
  if (status === 403) return 'chave_recusada';
  if (status === 404) return 'modelo_retirado';
  if (status === 400 && /model/i.test(texto)) return 'modelo_retirado';
  // 5xx, 408, 429, 409, timeout, rede: pode melhorar sozinho, entao nao pausa nada.
  return null;
}

/** Extrai status e corpo da mensagem que os provedores lancam (`provider HTTP 401: {...}`). */
export function lerErroLancado(provedor: string, erro: unknown): ErroDeProvedor {
  const mensagem = erro instanceof Error ? erro.message : String(erro ?? '');
  const achado = /HTTP (\d{3})\s*:?\s*([\s\S]*)$/.exec(mensagem);
  const status = achado ? Number(achado[1]) : (erro as { status?: number } | null)?.status;
  return { provedor, status, mensagem };
}

/** O que a porta precisa para abrir o aviso; o index liga isso ao RPC. */
export interface Avisador {
  avisarGestor: (assunto: string, texto: string, origem: string) => Promise<void>;
}

/** Fila ou rotina: sem pessoa chamando. */
export interface QuemFalou {
  ehRotina: boolean;
  funcao: string;
  workspaceId: string | null;
}

/**
 * Dia no fuso de Brasilia. E a parte final da `origem` do aviso: o RPC nao repete aviso
 * com a mesma origem, entao uma chave ruim avisa uma vez por dia e nao a cada requisicao.
 */
export function diaDoAviso(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(agora);
}

const NOME_DA_FALHA: Record<Exclude<TipoDeFalhaPermanente, null>, string> = {
  chave_recusada: 'chave recusada',
  sem_credito: 'sem credito',
  modelo_retirado: 'modelo retirado pelo provedor',
};

/**
 * Chamado depois que a cadeia inteira falhou. Devolve a pausa a mandar na resposta quando a
 * falha e permanente em uma rotina; avisa o gestor de TI nos dois casos (rotina e pessoa).
 *
 * Aviso de queda passageira NAO sai daqui: o painel de saude (etapa 020) e a telemetria ja
 * mostram, e avisar a cada 5xx viraria ruido.
 */
export async function tratarFalhaDaCadeia(
  falhas: ErroDeProvedor[],
  quem: QuemFalou,
  avisador: Avisador,
  agora: Date = new Date(),
): Promise<{ pausar: boolean; tipo: TipoDeFalhaPermanente; motivo?: string }> {
  const permanentes = falhas
    .map((f) => ({ ...f, tipo: classificarFalha(f.provedor, f.status, f.mensagem) }))
    .filter((f): f is ErroDeProvedor & { tipo: Exclude<TipoDeFalhaPermanente, null> } =>
      f.tipo !== null
    );
  if (permanentes.length === 0) return { pausar: false, tipo: null };

  // O primeiro da cadeia e o que o gestor precisa consertar; os demais entram no texto.
  const principal = permanentes[0];
  const dia = diaDoAviso(agora);
  const detalhe = permanentes
    .map((p) => `${p.provedor} (${NOME_DA_FALHA[p.tipo]}): ${p.mensagem.slice(0, 180)}`)
    .join(' | ');
  const assunto = permanentes.some((p) => p.tipo === 'sem_credito')
    ? 'IA: provedor sem credito'
    : permanentes.some((p) => p.tipo === 'modelo_retirado')
      ? 'IA: modelo retirado pelo provedor'
      : 'IA: chave de provedor recusada';
  const texto = quem.ehRotina
    ? `A rotina ${quem.funcao} pausou porque o provedor recusou de forma permanente. ` +
      `Troque a chave ou o modelo para ela voltar. Detalhe: ${detalhe}`
    : `A chamada de IA na funcao ${quem.funcao} caiu para a reserva e o provedor principal ` +
      `recusou de forma permanente. Confira a chave e o modelo. Detalhe: ${detalhe}`;
  // `origem` do aviso: uma por provedor/tipo/funcao por dia.
  const origem = `llm_gateway:${principal.provedor}:${principal.tipo}:${quem.funcao}:${dia}`;

  try {
    await avisador.avisarGestor(assunto, texto, origem);
  } catch (e) {
    // Sem aviso a porta ainda responde; o erro fica no log com nome fixo para o alerta achar.
    console.error(
      JSON.stringify({
        event: 'aviso_de_provedor_nao_enviado',
        origem,
        detail: e instanceof Error ? e.message : String(e),
      }),
    );
  }

  // Etapa 450: rotina nao insiste. Pessoa continua podendo pedir de novo (a reserva ja tentou).
  return {
    pausar: quem.ehRotina,
    tipo: principal.tipo,
    motivo: `${principal.provedor}: ${NOME_DA_FALHA[principal.tipo]}`,
  };
}
