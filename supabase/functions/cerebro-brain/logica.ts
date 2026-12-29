/**
 * Partes puras do cerebro-brain (sem import de Deno), para o vitest alcançar.
 */

/** Relação gravada quando duas entidades aparecem na mesma frase do texto extraído. */
export const RELACAO_COOCORRENCIA = 'mencionado_junto';

export interface ParCoocorrente {
  a: string;
  b: string;
  /** Em quantas frases os dois aparecem juntos. */
  frases: number;
  /** Primeira frase em que apareceram juntos (evidência da relação). */
  trecho: string;
}

const escaparRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Pares de nomes citados na mesma frase. Não infere nada além da proximidade no texto. */
export function paresCoocorrentes(texto: string, nomes: string[], limite = 100): ParCoocorrente[] {
  const buscas = [...new Set(nomes)].map((nome) => ({
    nome,
    re: new RegExp(`(?<![\\p{L}\\p{N}])${escaparRegex(nome)}(?![\\p{L}\\p{N}])`, 'iu'),
  }));
  const pares = new Map<string, ParCoocorrente>();
  for (const frase of texto.split(/(?<=[.!?;])\s+|\n+/)) {
    const citados = buscas.filter((n) => n.re.test(frase)).map((n) => n.nome);
    for (let i = 0; i < citados.length; i += 1) {
      for (let j = i + 1; j < citados.length; j += 1) {
        const [a, b] = [citados[i], citados[j]].sort();
        const chave = JSON.stringify([a, b]);
        const par = pares.get(chave);
        if (par) par.frases += 1;
        else if (pares.size < limite)
          pares.set(chave, { a, b, frases: 1, trecho: frase.trim().slice(0, 280) });
      }
    }
  }
  return [...pares.values()];
}

/** Força 0..1 que cresce com o número de vezes que o par foi visto junto. */
export const forcaDaRelacao = (mencoes: number) => mencoes / (mencoes + 1);

const PALAVRAS_VAZIAS = new Set(
  'que qual quais como para por com sem sobre das dos uma uns umas nos nas pelo pela este esta esse essa isso aquele ser são está estão tem têm foi mais menos muito quando onde quem porque'.split(
    ' ',
  ),
);

/** Termos pesquisáveis da pergunta: só letras e números, seguros para `to_tsquery`. */
export function termosDaPergunta(pergunta: string): string[] {
  const palavras = pergunta.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return [...new Set(palavras.filter((p) => !PALAVRAS_VAZIAS.has(p)))].slice(0, 12);
}

const semAcento = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Ordena os trechos pelo número de termos distintos da pergunta que cada um contém. */
export function ordenarPorRelevancia<T extends { content: string }>(
  trechos: T[],
  termos: string[],
): T[] {
  const alvos = termos.map(semAcento);
  return trechos
    .map((trecho) => {
      const texto = semAcento(trecho.content);
      return { trecho, pontos: alvos.filter((t) => texto.includes(t)).length };
    })
    .sort((x, y) => y.pontos - x.pontos)
    .map((x) => x.trecho);
}

export interface TrechoEmCamadas {
  content: string;
  l0_abstract?: string | null;
  l1_overview?: string | null;
}

/** L0 de todos os trechos, L1 dos três primeiros e o texto integral (L2) só do primeiro. */
export function contextoEmCamadas(trechos: TrechoEmCamadas[]): string {
  const l0 = trechos.map((t) => `- ${t.l0_abstract || t.content.slice(0, 200)}`);
  const l1 = trechos.slice(0, 3).map((t) => t.l1_overview || t.content.slice(0, 2000));
  return [
    `L0 (resumos):\n${l0.join('\n')}`,
    `L1 (visão geral):\n${l1.join('\n---\n').slice(0, 3000)}`,
    `L2 (trecho principal):\n${(trechos[0]?.content ?? '').slice(0, 2000)}`,
  ].join('\n\n');
}
