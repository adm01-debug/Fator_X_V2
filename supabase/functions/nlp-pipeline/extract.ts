// Extratores do nlp-pipeline sem dependencia de Deno: importados pela edge e pelo Vitest.

export type Entity = { type: string; value: string; confidence: number };

/**
 * `\b` do JavaScript so conhece ASCII: "boné " e "já " nao tem fronteira depois
 * da letra acentuada. A fronteira aqui considera qualquer letra ou digito.
 */
export function palavraRegex(fonte: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}_])(?:${fonte})(?![\\p{L}\\p{N}_])`, 'iu');
}

/** Digitos verificadores do CPF (11 digitos, sem pontuacao). */
function cpfValido(digitos: string): boolean {
  if (digitos.length !== 11 || /^(\d)\1{10}$/.test(digitos)) return false;
  return [9, 10].every((tamanho) => {
    let soma = 0;
    for (let i = 0; i < tamanho; i++) soma += Number(digitos[i]) * (tamanho + 1 - i);
    return ((soma * 10) % 11) % 10 === Number(digitos[tamanho]);
  });
}

export function extractCPF(text: string): Entity[] {
  const re = /\b(\d{3}\.?\d{3}\.?\d{3}-?\d{2})\b/g;
  return Array.from(text.matchAll(re), (m) => m[1])
    // 11 digitos corridos com cara de celular (DDD + 9...) e sem digito verificador
    // valido sao telefone, nao CPF.
    .filter((v) => !(/^\d{2}9\d{8}$/.test(v) && !cpfValido(v)))
    .map((v) => ({ type: 'cpf', value: v.replace(/\D/g, ''), confidence: 0.99 }));
}

export function extractPhone(text: string): Entity[] {
  // Fixo (4+4) ou celular (9+4); nunca um pedaco de uma sequencia maior de digitos.
  // O zero de discagem interurbana ("011 ...", "(011) ...") fica fora do numero.
  const re =
    /(?<!\d)(?:\+?55\s?)?\(?(?:0(?=\d{2}[\s)]))?(\d{2})\)?\s?(9\d{4}|\d{4})[-\s]?(\d{4})(?!\d)/g;
  return Array.from(text.matchAll(re))
    // 11 digitos corridos que fecham como CPF sao CPF.
    .filter((m) => !(/^\d{11}$/.test(m[0]) && cpfValido(m[0])))
    .map((m) => ({ type: 'phone', value: `+55${m[1]}${m[2]}${m[3]}`, confidence: 0.95 }));
}

export function extractProduct(text: string): string | undefined {
  // Common Promo Brindes products
  const products = [
    'caneta', 'agenda', 'caneca', 'camiseta', 'boné', 'mochila', 'sacola', 'chaveiro',
    'squeeze', 'garrafa', 'crachá', 'bloco', 'mousepad', 'guarda-chuva', 'pen drive',
    'pendrive', 'power bank', 'fone', 'lápis', 'régua', 'calendário', 'caderno',
  ];
  return products.find((p) => palavraRegex(`${p}s?`).test(text));
}

export function temUrgencia(text: string): boolean {
  return palavraRegex(
    'urgente|asap|agora|hoje|imediato|emergência|emergencia|preciso (?:já|agora|hoje)',
  ).test(text);
}
