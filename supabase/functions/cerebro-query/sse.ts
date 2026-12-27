/**
 * O `llm-gateway` responde em SSE (`data: {"token":"..."}`) e a tela de busca concatena o
 * corpo como texto. Este transform entrega só o texto dos tokens e, no fim, a `cauda`
 * (sentinela + citações). Quadro de erro do gateway interrompe o stream: sem isso a resposta
 * parcial apareceria como completa.
 */
export function textoDoSse(cauda: string): TransformStream<Uint8Array, Uint8Array> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let pendente = '';

  const linha = (texto: string, controller: TransformStreamDefaultController<Uint8Array>) => {
    if (!texto.startsWith('data: ')) return;
    const bruto = texto.slice(6).trim();
    if (!bruto || bruto === '[DONE]') return;
    let quadro: { token?: unknown; error?: unknown };
    try {
      quadro = JSON.parse(bruto);
    } catch {
      return;
    }
    if (typeof quadro.error === 'string') throw new Error(quadro.error);
    if (typeof quadro.token === 'string') controller.enqueue(encoder.encode(quadro.token));
  };

  return new TransformStream({
    transform(pedaco, controller) {
      pendente += decoder.decode(pedaco, { stream: true });
      const linhas = pendente.split('\n');
      pendente = linhas.pop() ?? '';
      for (const l of linhas) linha(l, controller);
    },
    flush(controller) {
      linha(pendente + decoder.decode(), controller);
      controller.enqueue(encoder.encode(cauda));
    },
  });
}
