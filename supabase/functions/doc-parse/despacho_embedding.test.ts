// E158: o pedido de embedding saia fire-and-forget. Sem `waitUntil` o isolate
// encerra assim que a resposta sai e o fetch e cancelado em silencio: o
// documento e marcado `indexed` e `match_documents` fica sem dados.
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts';
import { segurarAteGravar } from '../llm-gateway/carteira.ts';

Deno.test('despacho fire-and-forget passa pelo waitUntil do runtime', () => {
  const seguras: Promise<unknown>[] = [];
  const antes = (globalThis as { EdgeRuntime?: unknown }).EdgeRuntime;
  (globalThis as { EdgeRuntime?: unknown }).EdgeRuntime = {
    waitUntil: (p: Promise<unknown>) => {
      seguras.push(p);
    },
  };
  try {
    const envio = Promise.resolve()
      .then(() => undefined)
      .catch(() => {});
    segurarAteGravar(envio);
    assertEquals(seguras.length, 1, 'o envio tem de ser entregue ao runtime');
  } finally {
    if (antes === undefined) delete (globalThis as { EdgeRuntime?: unknown }).EdgeRuntime;
    else (globalThis as { EdgeRuntime?: unknown }).EdgeRuntime = antes;
  }
});

Deno.test('sem runtime a chamada nao quebra a resposta', () => {
  const antes = (globalThis as { EdgeRuntime?: unknown }).EdgeRuntime;
  delete (globalThis as { EdgeRuntime?: unknown }).EdgeRuntime;
  try {
    let levantou = false;
    try {
      segurarAteGravar(Promise.resolve());
    } catch {
      levantou = true;
    }
    assertEquals(levantou, false);
  } finally {
    if (antes !== undefined) (globalThis as { EdgeRuntime?: unknown }).EdgeRuntime = antes;
  }
});
