// Sinal de descontinuacao de versao de contrato (RFC 9745 `Deprecation` e RFC 8594
// `Sunset`). Sem isto o versionamento v1/v2 nao tem como aposentar a v1: o cliente
// nunca fica sabendo que a versao que ele usa vai sair, e `x-api-version: v1`
// continuaria valido para sempre.
//
// O aviso nao muda o comportamento: a versao descontinuada segue validando e
// respondendo exatamente como antes. Sao so cabecalhos de resposta.

/** Descontinuacao de UMA versao de um contrato. */
export interface AvisoDescontinuacao {
  /** Data em que a versao sai do ar, `AAAA-MM-DD`. */
  sunset: string;
  /** Versao que o cliente deve passar a usar. */
  successor: string;
}

/**
 * Declaracao que fica ao lado de `v1`/`v2` no objeto de contrato. A chave nao e
 * um schema, entao `parseBody` nunca a resolve como versao: a checagem la exige
 * `typeof valor.safeParse === 'function'`.
 */
export const CHAVE_DESCONTINUADAS = '__descontinuadas' as const;

export type MapaDescontinuadas = Record<string, AvisoDescontinuacao>;

// Avisos pendentes por requisicao. Chaveado pela propria `Request`, entao some
// junto com ela e nao vaza entre chamadas concorrentes na mesma isolate.
const pendentes = new WeakMap<Request, AvisoDescontinuacao & { version: string }>();

/** Chamado por `parseBody` quando a versao resolvida esta descontinuada. */
export function marcarDescontinuada(
  req: Request,
  version: string,
  aviso: AvisoDescontinuacao,
): void {
  pendentes.set(req, { ...aviso, version });
}

/**
 * Cabecalhos de descontinuacao desta requisicao, ou objeto vazio. Lido pelo
 * construtor de cabecalhos, entao vale para toda resposta da edge — sucesso,
 * 422 ou erro — sem que nenhuma das 89 edges precise mudar.
 */
export function cabecalhosDescontinuacao(req: Request): Record<string, string> {
  const aviso = pendentes.get(req);
  if (!aviso) return {};
  const sunset = new Date(`${aviso.sunset}T00:00:00Z`);
  if (Number.isNaN(sunset.getTime())) return {};
  return {
    // RFC 9745: a versao ja esta descontinuada neste momento.
    Deprecation: 'true',
    // RFC 8594: data-hora em que ela para de responder.
    Sunset: sunset.toUTCString(),
    Link: `<${aviso.successor}>; rel="successor-version"`,
  };
}

/** Le a declaracao do objeto de contrato, se houver. */
export function descontinuadasDoContrato(contrato: unknown): MapaDescontinuadas | null {
  if (!contrato || typeof contrato !== 'object') return null;
  if (!Object.prototype.hasOwnProperty.call(contrato, CHAVE_DESCONTINUADAS)) return null;
  const mapa = (contrato as Record<string, unknown>)[CHAVE_DESCONTINUADAS];
  if (!mapa || typeof mapa !== 'object') return null;
  return mapa as MapaDescontinuadas;
}
