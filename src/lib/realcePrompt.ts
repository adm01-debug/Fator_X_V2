/** Partes de um prompt que o editor destaca. */
export type TipoDeTrecho = 'texto' | 'variavel' | 'titulo' | 'codigo' | 'tag' | 'papel';

export interface TrechoDoPrompt {
  tipo: TipoDeTrecho;
  texto: string;
}

// Uma alternativa por tipo, na ordem de `TIPOS`. Bloco ``` sem fechamento vai até o fim do texto,
// para o destaque não piscar enquanto a pessoa digita.
const PADRAO =
  /(```[\s\S]*?(?:```|(?![\s\S]))|`[^`\n]+`)|(\{\{[^{}\n]+\}\}|\$\{[^{}\n]+\})|(^#{1,6} [^\n]*)|(<\/?[A-Za-z][\w-]*>)|(^(?:system|user|assistant|sistema|usuário|assistente):)/gim;
const TIPOS: TipoDeTrecho[] = ['codigo', 'variavel', 'titulo', 'tag', 'papel'];

/** Divide o prompt em trechos; juntos, os textos são exatamente o original. */
export function trechosDoPrompt(prompt: string): TrechoDoPrompt[] {
  const trechos: TrechoDoPrompt[] = [];
  let cursor = 0;
  for (const achado of prompt.matchAll(PADRAO)) {
    const inicio = achado.index ?? 0;
    if (inicio > cursor) trechos.push({ tipo: 'texto', texto: prompt.slice(cursor, inicio) });
    const grupo = achado.slice(1).findIndex((g) => g !== undefined);
    trechos.push({ tipo: TIPOS[grupo], texto: achado[0] });
    cursor = inicio + achado[0].length;
  }
  if (cursor < prompt.length) trechos.push({ tipo: 'texto', texto: prompt.slice(cursor) });
  return trechos;
}
