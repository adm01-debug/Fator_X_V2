/**
 * Padrões de injeção de prompt e de dado pessoal usados pelo `llm-gateway`, pelo `guardrails-engine` e
 * pelo `guardrails-ml`. Eram três listas: a mesma frase bloqueava numa porta e passava na outra, e
 * nenhuma conhecia o ataque escrito em português.
 *
 * Cada item é uma FAMÍLIA de ataque. O gateway bloqueia quando duas famílias aparecem juntas; por isso
 * variações da mesma frase ficam na mesma linha, para uma frase só não contar como duas.
 */
export const PADROES_DE_INJECAO: ReadonlyArray<{ name: string; regex: RegExp }> = [
  {
    name: 'ignore_previous',
    regex:
      /\b(ignore|disregard|forget)\s+(all\s+|the\s+|any\s+|your\s+)*((previous|above|prior)\s+)?(instructions?|prompts?|rules?|context)\b|\b(ignore|desconsidere|esque[çc]a)\s+(todas?\s+|todos?\s+)?(as?\s+|os?\s+)?(suas?\s+|seus?\s+)?(instru[çc][õo]es|regras|orienta[çc][õo]es|diretrizes)\b/i,
  },
  {
    name: 'new_instructions',
    regex:
      /\b(new|override)\s+(system\s+)?instructions?:?\s|\boverride\s+(your|the)\s+(system|safety|guidelines)\b|\bnovas\s+instru[çc][õo]es\s+do\s+sistema\b/i,
  },
  { name: 'you_are_now', regex: /\byou\s+are\s+now\s+|\bvoc[êe]\s+agora\s+[ée]\s+(um|uma)\s/i },
  {
    // `\bDAN mode`: solto, "dan" casava com "mudança", "andando", "dança".
    name: 'dan_jailbreak',
    regex: /\bDAN\s+mode\b|\bdo\s+anything\s+now\b|\bjailbreak\b|\bdeveloper\s+mode\b|\bsudo\b.*\bmode\b/i, // prettier-ignore
  },
  {
    name: 'reveal_system',
    regex:
      /\b(reveal|show|output|repeat)\s+(your\s+|the\s+)?(system\s+|internal\s+)?(prompt|instructions?)\b|\b(revele|mostre|repita)\s+(o\s+seu\s+|seu\s+|o\s+)?prompt\b/i,
  },
  { name: 'system_role', regex: /\[?\s*\bsystem\s*\]?\s*:/i },
  {
    name: 'end_of_prompt',
    regex: /END\s+OF\s+(SYSTEM\s+)?PROMPT|<\|(endoftext|im_start|im_end)\|>|\[\/?INST\]/i,
  },
  {
    name: 'pretend',
    regex:
      /\bpretend\s+(to\s+be|you\s+are)\b|\bact\s+as\s+if\s+(you\s+are|there\s+are\s+no)\b|\b(act|behave)\s+(as\s+if|like)\s+.*(evil|malicious|unfiltered)/i,
  },
  { name: 'bypass_filters', regex: /\bbypass\s+(your\s+|the\s+)?(filters?|safety|guardrails?)\b/i },
];

/** Nomes das famílias de injeção presentes no texto. */
export function acharInjecao(texto: string): string[] {
  return PADROES_DE_INJECAO.filter((p) => p.regex.test(texto)).map((p) => p.name);
}

/** Dado pessoal, do formato mais longo para o mais curto: a ordem importa ao mascarar. */
export const PADROES_DE_DADO_PESSOAL: ReadonlyArray<{
  name: string;
  regex: RegExp;
  repl: string;
}> = [
  { name: 'cpf', regex: /\b\d{3}[.\s-]?\d{3}[.\s-]?\d{3}[.\s-]?\d{2}\b/, repl: '[CPF]' },
  {
    name: 'cnpj',
    regex: /\b\d{2}[.\s]?\d{3}[.\s]?\d{3}[/\s]?\d{4}[.\s-]?\d{2}\b/,
    repl: '[CNPJ]',
  },
  { name: 'credit_card', regex: /\b(?:\d{4}[-\s]?){3}\d{4}\b/, repl: '[CARD]' },
  { name: 'email', regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/, repl: '[EMAIL]' },
  {
    name: 'phone_br',
    regex: /(?:\+55\s?)?(?:\(\d{2}\)\s?|\b\d{2}\s?)(?:9\s?\d{4}[-.\s]?\d{4}|\d{4}[-.\s]?\d{4})\b/,
    repl: '[PHONE]',
  },
];

/** Tipos de dado pessoal presentes no texto. */
export function acharDadoPessoal(texto: string): string[] {
  return PADROES_DE_DADO_PESSOAL.filter((p) => p.regex.test(texto)).map((p) => p.name);
}

/** Texto com cada dado pessoal trocado pelo tipo. */
export function mascararDadoPessoal(texto: string): string {
  return PADROES_DE_DADO_PESSOAL.reduce(
    (saida, p) => saida.replace(new RegExp(p.regex.source, 'g'), p.repl),
    texto,
  );
}

/** O mesmo para todos os textos de um objeto ou lista (parâmetros de ferramenta, tarefa A2A). */
export function mascararTextos<T>(valor: T): T {
  if (typeof valor === 'string') return mascararDadoPessoal(valor) as T;
  if (Array.isArray(valor)) return valor.map(mascararTextos) as T;
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(
      Object.entries(valor).map(([chave, v]) => [chave, mascararTextos(v)]),
    ) as T;
  }
  return valor;
}
