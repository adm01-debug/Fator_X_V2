interface SpanComUso {
  span_id: string | null;
  parent_span_id: string | null;
  attributes?: unknown;
}

/**
 * Tokens e custo de uma execução. A mesma chamada ao modelo é anotada em mais de um nível
 * (navegador, raiz da edge e span `llm`): conta só o nível mais interno que trouxe a medida.
 */
export function usoDosSpans(spans: SpanComUso[]): { tokens: number; custo: number } {
  const pai = new Map(spans.map((s) => [s.span_id, s.parent_span_id]));
  const somar = (chaves: string[]) => {
    const valor = (s: SpanComUso) => {
      const a = (s.attributes ?? {}) as Record<string, unknown>;
      return chaves.reduce((soma, c) => soma + (Number(a[c]) || 0), 0);
    };
    const comMedida = spans.filter((s) => valor(s) > 0);
    const repetidos = new Set<string | null>();
    for (const s of comMedida) {
      let acima = s.parent_span_id;
      while (acima && !repetidos.has(acima)) {
        repetidos.add(acima);
        acima = pai.get(acima) ?? null;
      }
    }
    return comMedida.filter((s) => !repetidos.has(s.span_id)).reduce((t, s) => t + valor(s), 0);
  };
  return {
    tokens: somar(['gen_ai.usage.input_tokens', 'gen_ai.usage.output_tokens']),
    custo: somar(['cost.usd']),
  };
}
