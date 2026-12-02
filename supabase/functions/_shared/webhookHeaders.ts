/**
 * Etapa 061 do `docs/qa/04-PLANO.md` — o que de um cabeçalho de requisição pode ser
 * gravado em banco.
 *
 * `webhook-receiver` copiava TODOS os cabeçalhos da requisição, sem allowlist e sem
 * redação, e gravava o objeto inteiro em `webhook_events.headers` — inclusive nos
 * caminhos de rejeição, ou seja, até a tentativa recusada tinha seus cabeçalhos
 * persistidos. Entre eles vêm `authorization`, `x-api-key` e as assinaturas HMAC: a
 * credencial de quem chama o webhook ficava em texto claro numa tabela que qualquer
 * usuário logado consulta.
 *
 * Esta função mora em `_shared/` por um motivo específico: a regra de redação é a
 * parte que não pode errar, e aqui ela tem teste (`src/test/webhook-headers.test.ts`).
 *
 * O que ela NÃO faz: não altera a verificação de HMAC nem a checagem de IP. As duas
 * leem o objeto completo de cabeçalhos, que continua existindo em memória. O que muda
 * é apenas o que vai para o banco.
 */

/** Têm valor diagnóstico e não são segredo: vão com o valor. */
export const DIAGNOSTIC_HEADERS = [
  'content-type',
  'user-agent',
  'x-forwarded-for',
  'x-real-ip',
  'x-request-id',
  'x-event-type',
  'x-github-event',
  'x-github-delivery',
] as const;

/**
 * Credenciais e assinaturas: grava-se apenas o FATO de estarem presentes, porque
 * "veio sem assinatura" é informação de diagnóstico legítima — o valor nunca é.
 */
export const PRESENCE_ONLY_HEADERS = [
  'authorization',
  'x-api-key',
  'x-hub-signature',
  'x-hub-signature-256',
  'x-signature',
  'x-slack-signature',
  'x-webhook-secret',
  'cookie',
] as const;

export const PRESENCE_MARKER = '<presente>';

/**
 * Devolve só o que pode ser persistido. Qualquer cabeçalho fora das duas listas é
 * descartado — allowlist, não blocklist: cabeçalho novo que carregue segredo não
 * passa por omissão.
 */
export function pickSafeHeaders(headers: Record<string, string>): Record<string, string> {
  const safe: Record<string, string> = {};

  for (const name of DIAGNOSTIC_HEADERS) {
    const value = headers[name];
    if (value !== undefined) safe[name] = value;
  }

  for (const name of PRESENCE_ONLY_HEADERS) {
    if (headers[name] !== undefined) safe[name] = PRESENCE_MARKER;
  }

  return safe;
}
