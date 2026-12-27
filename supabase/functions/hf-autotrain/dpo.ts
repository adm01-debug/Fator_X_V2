/** Uma interação avaliada pelo usuário, como `agent_traces` a guarda. */
export interface TraceAvaliada {
  input?: unknown;
  output?: unknown;
  metadata?: unknown;
}

export type ParDpo = { prompt: string; chosen: string; rejected: string };

const texto = (objeto: unknown, campo: string): string => {
  const valor = (objeto as Record<string, unknown> | null)?.[campo];
  return typeof valor === 'string' ? valor.trim() : '';
};

/**
 * Pares de preferência: a resposta aprovada e a reprovada da MESMA pergunta. Cada trace virava um par
 * com um lado vazio, então nenhum ficava completo e o dataset saía sempre "insuficiente".
 */
export function paresDeDpo(traces: TraceAvaliada[]): {
  completePairs: ParDpo[];
  partialPairs: ParDpo[];
} {
  const porPergunta = new Map<
    string,
    { prompt: string; positivas: Set<string>; negativas: Set<string> }
  >();
  for (const t of traces) {
    const prompt = texto(t.input, 'user_message');
    const resposta = texto(t.output, 'content');
    const avaliacao = texto(t.metadata, 'user_feedback');
    if (!prompt || !resposta || !['positive', 'negative'].includes(avaliacao)) continue;
    const chave = prompt.toLowerCase().replace(/\s+/g, ' ');
    const grupo = porPergunta.get(chave) ?? {
      prompt,
      positivas: new Set<string>(),
      negativas: new Set<string>(),
    };
    (avaliacao === 'positive' ? grupo.positivas : grupo.negativas).add(resposta);
    porPergunta.set(chave, grupo);
  }

  const completePairs: ParDpo[] = [];
  const partialPairs: ParDpo[] = [];
  for (const { prompt, positivas, negativas } of porPergunta.values()) {
    const aprovadas = [...positivas];
    // A mesma resposta aprovada por um e reprovada por outro não ensina preferência.
    const reprovadas = [...negativas].filter((r) => !positivas.has(r));
    const pares = Math.min(aprovadas.length, reprovadas.length);
    for (let i = 0; i < Math.max(aprovadas.length, reprovadas.length); i++) {
      (i < pares ? completePairs : partialPairs).push({
        prompt,
        chosen: aprovadas[i] ?? '',
        rejected: reprovadas[i] ?? '',
      });
    }
  }
  return { completePairs, partialPairs };
}
