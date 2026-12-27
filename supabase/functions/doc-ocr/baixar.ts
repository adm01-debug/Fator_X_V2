import { fetchWithTimeout } from '../_shared/retry.ts';
import { webhookTargetError } from '../_shared/scheduleTarget.ts';

export type Download =
  | { bytes: Uint8Array<ArrayBuffer>; erro: null }
  | { bytes: null; erro: 'destino' | 'resposta' | 'tamanho' };

/**
 * Baixa um arquivo cuja URL veio de fora (usuário ou ferramenta de agente). Só https público;
 * redirecionamento não é seguido, porque pularia essa conferência; e a leitura para no teto,
 * em vez de carregar o arquivo inteiro para só depois medir.
 */
export async function baixarDeFora(
  url: string,
  maxBytes: number,
  timeoutMs = 20_000,
): Promise<Download> {
  if (webhookTargetError(url, undefined)) return { bytes: null, erro: 'destino' };
  const resp = await fetchWithTimeout(url, { redirect: 'manual', timeoutMs });
  // Página de login ou de erro em texto não é imagem nem áudio.
  if (!resp.ok || /^text\/|json/i.test(resp.headers.get('content-type') ?? '')) {
    await resp.body?.cancel();
    return { bytes: null, erro: 'resposta' };
  }
  if (Number(resp.headers.get('content-length') ?? 0) > maxBytes) {
    await resp.body?.cancel();
    return { bytes: null, erro: 'tamanho' };
  }

  const partes: Uint8Array[] = [];
  let total = 0;
  const leitor = resp.body?.getReader();
  while (leitor) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await leitor.cancel();
      return { bytes: null, erro: 'tamanho' };
    }
    partes.push(value);
  }
  const bytes = new Uint8Array(total);
  let inicio = 0;
  for (const parte of partes) {
    bytes.set(parte, inicio);
    inicio += parte.byteLength;
  }
  return { bytes, erro: null };
}
