/**
 * Privacidade e teto de volume do que vai para o Sentry (serviço externo).
 *
 * Decisão do dono em 25/12/2026: o monitoramento de erros usa o Sentry online
 * (organização `promobrindes`, dados na Europa). Regra da casa: nenhuma
 * informação de pessoa sai do sistema — só o erro técnico. Este módulo é a
 * última barreira antes do envio.
 *
 * Limite conhecido: a máscara reconhece FORMATO (e-mail, CPF, telefone, token,
 * valor de chave do Postgres). Nome de pessoa em texto livre não tem formato e
 * não é reconhecido — por isso mensagem de erro não deve carregar nome.
 * Número de 10 ou 11 dígitos é tratado como telefone/CPF mesmo quando é só um
 * código: errar para o lado de esconder é o comportamento desejado.
 */

const PADROES: Array<[RegExp, string]> = [
  // Rótulos de elemento nas trilhas de clique (`button[aria-label="Excluir Maria"]`)
  // trazem o texto da tela, inclusive nome de pessoa.
  [/\[(aria-label|title|alt|name)="[\s\S]*?"\]/g, '[$1]'],
  // Token JWT (sessão do Supabase) — nunca pode sair.
  [/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '[token]'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]'],
  // Detalhe de erro do Postgres: `Key (nome)=(Maria da Silva) already exists`.
  // O valor entre parênteses é dado de cadastro, qualquer que seja a coluna.
  [/\)=\((?:[^()]|\([^()]*\))*\)?/g, ')=([valor])'],
  // CPF com ou sem pontuação.
  [/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[cpf]'],
  // Telefone com o código do país colado no DDD (`+5511987654321`): o padrão
  // geral abaixo exige uma fronteira antes do DDD, que não existe neste formato.
  [/\+?\b55[\s.-]?\(?[1-9]\d\)?[\s.-]?9?\d{4}[\s.-]?\d{4}\b/g, '[telefone]'],
  // Telefone brasileiro: +55, DDD e 8 ou 9 dígitos.
  [/(?:\+?55\s?)?\(?\b[1-9]\d\)?[\s.-]?9?\d{4}[\s.-]?\d{4}\b/g, '[telefone]'],
  // Query e fragmento de endereço dentro de um texto (`?nome=ilike.*maria*`,
  // `#access_token=…`): o trecho inteiro sai.
  [/((?:https?:\/\/|\/)[^\s?#"'()]*)[?#][^\s"'()]*/g, '$1'],
  // `Failing row contains (…)` do Postgres é o registro inteiro. Vai até o fim do
  // texto porque o SDK pode cortar a mensagem antes do parêntese final.
  [/(Failing row contains )\([\s\S]*/g, '$1([valor])'],
  // Caminho de arquivo no Storage: o nome do arquivo costuma dizer de quem é.
  [
    /(\/storage\/v1\/(?:object|render\/image)(?:\/(?:public|sign|authenticated|upload\/sign|info))?\/[^/\s"'?#]+)\/[^\s"'?#)]+/g,
    '$1/[arquivo]',
  ],
  // Tópico do fórum público: o identificador abre a página sem login.
  [/(\/help\/[^/\s"']+\/forum\/)[^/?#\s"'()]+/g, '$1[codigo]'],
];

/** Troca e-mail, CPF, telefone, token e valor de chave do Postgres por marcadores. */
export function mascararTexto(texto: string): string {
  let saida = texto;
  for (const [padrao, marcador] of PADROES) saida = saida.replace(padrao, marcador);
  return saida;
}

const PROFUNDIDADE_MAXIMA = 6;
/** Campos que saem escondidos pelo nome, qualquer que seja o formato do valor. */
const CAMPO_SECRETO = /senha|passw(or)?d|secret|authorization|cookie|api[_-]?key/i;
/** Idem, só para texto: `prompt_tokens: 120` é contagem, não segredo. */
const CAMPO_DE_TEXTO_SECRETO =
  /token|file_?name|file_?path|storage_?path|audio_path|nome_?arquivo/i;

function campoSecreto(chave: string, valor: unknown): boolean {
  if (CAMPO_SECRETO.test(chave)) return true;
  return typeof valor !== 'number' && CAMPO_DE_TEXTO_SECRETO.test(chave);
}

/**
 * Aplica `mascararTexto` em todo texto de um valor qualquer. Abaixo da
 * profundidade máxima o conteúdo é cortado em vez de sair sem máscara.
 */
export function mascararValor(valor: unknown, profundidade = 0): unknown {
  if (typeof valor === 'string') return mascararTexto(valor);
  if (valor === null || typeof valor !== 'object') return valor;
  if (profundidade >= PROFUNDIDADE_MAXIMA) return '[cortado]';
  if (Array.isArray(valor)) return valor.map((item) => mascararValor(item, profundidade + 1));
  const saida: Record<string, unknown> = {};
  for (const [chave, item] of Object.entries(valor as Record<string, unknown>)) {
    saida[chave] = campoSecreto(chave, item) ? '[oculto]' : mascararValor(item, profundidade + 1);
  }
  return saida;
}

/**
 * Tira a query string e o fragmento de um endereço. As chamadas ao banco levam
 * o filtro na query (`?nome=ilike.*maria*`), e nome não tem formato para a
 * máscara reconhecer: o trecho inteiro sai.
 */
export function semQueryString(url: string): string {
  const corte = url.search(/[?#]/);
  return corte === -1 ? url : url.slice(0, corte);
}

/** Atributos de span que carregam só a query string ou o fragmento. */
const ATRIBUTOS_DESCARTADOS = /(^|\.)(query|fragment)$/;
/** Atributos de span que carregam um endereço. */
const ATRIBUTOS_DE_ENDERECO = /(^|\.)(url|full|target|route|path|name|description)$|url/i;

/**
 * Limpa um span de desempenho antes do envio: tira a query string do nome e dos
 * atributos de endereço e passa a máscara no resto. Spans não passam pelo
 * `beforeSend` dos erros, então precisam de limpeza própria.
 */
export function limparSpan<T extends { name: string; attributes?: Record<string, unknown> }>(
  span: T,
): T {
  span.name = mascararTexto(span.name).replace(/[?#]\S*/g, '');
  const atributos: Record<string, unknown> = {};
  for (const [chave, valor] of Object.entries(span.attributes ?? {})) {
    if (ATRIBUTOS_DESCARTADOS.test(chave)) continue;
    // O SDK copia o usuário do escopo para cada span; só o id pode sair.
    if (chave.startsWith('user.') && chave !== 'user.id') continue;
    if (campoSecreto(chave, valor)) {
      atributos[chave] = '[oculto]';
    } else if (typeof valor === 'string') {
      const texto = mascararTexto(valor);
      atributos[chave] = ATRIBUTOS_DE_ENDERECO.test(chave) ? texto.replace(/[?#]\S*/g, '') : texto;
    } else {
      atributos[chave] = mascararValor(valor);
    }
  }
  span.attributes = atributos as T['attributes'];
  return span;
}

interface Trilha {
  category?: string;
  message?: string;
  data?: Record<string, unknown>;
}

/** Trilha de navegação/clique/rede. A do console é descartada: leva o objeto logado inteiro. */
export function limparTrilha<T extends Trilha>(trilha: T): T | null {
  if (trilha.category === 'console') return null;
  if (typeof trilha.message === 'string') trilha.message = mascararTexto(trilha.message);
  if (trilha.data) {
    const dados = mascararValor(trilha.data) as Record<string, unknown>;
    for (const chave of ['url', 'to', 'from']) {
      const valor = dados[chave];
      if (typeof valor === 'string') dados[chave] = semQueryString(valor);
    }
    trilha.data = dados;
  }
  return trilha;
}

interface Evento {
  message?: string;
  transaction?: string;
  request?: {
    url?: string;
    headers?: Record<string, string>;
    query_string?: unknown;
    cookies?: unknown;
    data?: unknown;
  };
  exception?: {
    values?: Array<{
      type?: string;
      value?: string;
      mechanism?: { data?: unknown };
      stacktrace?: { frames?: Array<{ filename?: string; abs_path?: string }> };
    }>;
  };
  extra?: unknown;
  contexts?: unknown;
  tags?: unknown;
  breadcrumbs?: Trilha[];
  user?: { id?: string | number };
}

const semEnderecoSensivel = (url: string) => mascararTexto(semQueryString(url));

/**
 * Objeto que não é `Error` (a resposta de erro do banco, por exemplo) é anexado
 * inteiro pelo SDK: ficam só o código e a mensagem.
 */
function soCodigoEMensagem(extra: unknown): unknown {
  const bruto = (extra as { __serialized__?: Record<string, unknown> }).__serialized__;
  if (!bruto) return extra;
  return {
    ...(extra as Record<string, unknown>),
    __serialized__: { code: bruto.code, message: bruto.message },
  };
}

/** Última limpeza do evento inteiro antes do envio. */
export function limparEvento<T extends object>(evento: T): T {
  const e = evento as Evento;
  if (e.request) {
    const agente = e.request.headers?.['User-Agent'];
    if (e.request.url) e.request.url = semEnderecoSensivel(e.request.url);
    e.request.headers = agente ? { 'User-Agent': agente } : {};
    delete e.request.query_string;
    delete e.request.cookies;
    delete e.request.data;
  }
  if (typeof e.message === 'string') e.message = mascararTexto(e.message);
  if (typeof e.transaction === 'string') e.transaction = semEnderecoSensivel(e.transaction);
  for (const excecao of e.exception?.values ?? []) {
    if (typeof excecao.value === 'string') excecao.value = mascararTexto(excecao.value);
    if (excecao.mechanism?.data) {
      excecao.mechanism.data = mascararValor(excecao.mechanism.data);
    }
    for (const quadro of excecao.stacktrace?.frames ?? []) {
      if (quadro.filename) quadro.filename = semEnderecoSensivel(quadro.filename);
      if (quadro.abs_path) quadro.abs_path = semEnderecoSensivel(quadro.abs_path);
    }
  }
  if (e.extra) e.extra = mascararValor(soCodigoEMensagem(e.extra));
  if (e.contexts) e.contexts = mascararValor(e.contexts);
  if (e.tags) e.tags = mascararValor(e.tags);
  if (e.breadcrumbs) {
    e.breadcrumbs = e.breadcrumbs.map(limparTrilha).filter((t): t is Trilha => t !== null);
  }
  if (e.user) e.user = e.user.id === undefined ? {} : { id: e.user.id };
  return evento;
}

/** Assinatura do erro para o teto por aba. */
export function assinaturaDoEvento(evento: object): string {
  const e = evento as Evento;
  const excecao = e.exception?.values?.[0];
  return `${excecao?.type ?? ''}|${excecao?.value ?? e.message ?? ''}`.slice(0, 300);
}

/**
 * Teto de eventos enviados por aba.
 *
 * O plano gratuito do Sentry aceita 5.000 erros por mês somando TODOS os
 * sistemas e não tem limite de taxa por projeto (isso é do plano Business).
 * Sem este teto, uma tela em laço de erro gastaria a cota do mês em minutos.
 *
 * - O MESMO erro sai no máximo `tetoRepeticao` vezes enquanto a aba estiver
 *   aberta (não zera: laço de erro não volta a gastar cota).
 * - Erros DIFERENTES saem no máximo `tetoTotal` vezes por janela; a janela zera
 *   para que uma aba aberta o dia inteiro continue relatando erro novo.
 */
export const TETO_EVENTOS_POR_JANELA = 20;
export const TETO_REPETICAO_POR_ABA = 2;
export const JANELA_DO_TETO_MS = 60 * 60 * 1000;
/** Limite de assinaturas lembradas; acima disso a aba para de enviar. */
const MAXIMO_DE_ASSINATURAS = 500;

export function criarTetoPorSessao(
  tetoTotal = TETO_EVENTOS_POR_JANELA,
  tetoRepeticao = TETO_REPETICAO_POR_ABA,
  janelaMs = JANELA_DO_TETO_MS,
  agora: () => number = Date.now,
): (assinatura: string) => boolean {
  let inicioDaJanela = agora();
  let enviadosNaJanela = 0;
  const repeticoes = new Map<string, number>();
  return (assinatura: string): boolean => {
    const instante = agora();
    if (instante - inicioDaJanela >= janelaMs) {
      inicioDaJanela = instante;
      enviadosNaJanela = 0;
    }
    if (enviadosNaJanela >= tetoTotal) return false;
    const vezes = repeticoes.get(assinatura) ?? 0;
    if (vezes >= tetoRepeticao) return false;
    if (vezes === 0 && repeticoes.size >= MAXIMO_DE_ASSINATURAS) return false;
    repeticoes.set(assinatura, vezes + 1);
    enviadosNaJanela += 1;
    return true;
  };
}
