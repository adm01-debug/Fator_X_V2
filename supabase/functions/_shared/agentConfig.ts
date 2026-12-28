/**
 * `agents.config` num formato só, para toda edge que lê o cadastro do agente.
 *
 * Há registro com os campos em `config.config` em vez de na raiz. O campo da raiz vence; o que
 * faltar nela vem do aninhado. Sem import externo: a edge e o teste Vitest carregam este arquivo.
 */
const objeto = (valor: unknown): Record<string, unknown> | null =>
  valor && typeof valor === 'object' && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : null;

export function configDoAgente(bruto: unknown): Record<string, unknown> {
  const { config: aninhada, ...raiz } = objeto(bruto) ?? {};
  const campos = { ...objeto(aninhada) };
  for (const [chave, valor] of Object.entries(raiz)) {
    if (valor !== undefined && valor !== null) campos[chave] = valor;
  }
  return campos;
}
