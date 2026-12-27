import { fetchPublic, UrlGuardError } from './urlGuard.ts';

export type Download =
  | { bytes: Uint8Array<ArrayBuffer>; erro: null }
  | { bytes: null; erro: 'destino' | 'resposta' | 'tamanho' };

/**
 * Baixa um arquivo cuja URL veio de fora (usuário ou ferramenta de agente). A guarda é a de
 * `urlGuard.ts`: só destino público, conferido no DNS e a cada redirecionamento, com teto de tamanho e
 * de tempo. Aqui só entra o que é próprio de arquivo: exige https e recusa página em texto.
 */
export async function baixarDeFora(
  url: string,
  maxBytes: number,
  timeoutMs = 20_000,
): Promise<Download> {
  if (!/^https:/i.test(url.trim())) return { bytes: null, erro: 'destino' };
  let resp: Response;
  try {
    resp = await fetchPublic(url, { maxBytes, timeoutMs });
  } catch (err) {
    if (!(err instanceof UrlGuardError)) throw err;
    if (err.code === 'too_large') return { bytes: null, erro: 'tamanho' };
    return { bytes: null, erro: err.code === 'timeout' ? 'resposta' : 'destino' };
  }
  // Página de login ou de erro em texto não é imagem nem áudio.
  if (!resp.ok || /^text\/|json/i.test(resp.headers.get('content-type') ?? '')) {
    return { bytes: null, erro: 'resposta' };
  }
  return { bytes: new Uint8Array(await resp.arrayBuffer()), erro: null };
}
