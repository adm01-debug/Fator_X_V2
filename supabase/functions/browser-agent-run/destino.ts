import { isPrivateHost } from '../_shared/scheduleTarget.ts';
import { assertPublicUrl } from '../_shared/urlGuard.ts';

const MAX_REDIRECIONAMENTOS = 5;

/**
 * Devolve a URL quando ela é um destino público em http/https; senão lança.
 * Vale para a URL do usuário, para a que o modelo escolhe e para cada redirecionamento:
 * o texto da página volta ao chamador, então um host interno aqui vira vazamento.
 */
export function destinoPublico(url: string, base?: string): string {
  let destino: URL;
  try {
    destino = new URL(url, base);
  } catch {
    throw new Error('Endereço inválido');
  }
  if (destino.protocol !== 'https:' && destino.protocol !== 'http:') {
    throw new Error('Só é possível navegar em endereços http ou https');
  }
  if (destino.username || destino.password) {
    throw new Error('O endereço não pode carregar usuário e senha');
  }
  if (isPrivateHost(destino.hostname)) {
    throw new Error('O endereço aponta para uma rede interna');
  }
  return destino.toString();
}

/** Busca a página conferindo o destino a cada salto; `redirect: 'follow'` não daria essa chance. */
export async function buscarPagina(
  url: string,
  buscar: (url: string) => Promise<Response>,
): Promise<{ resposta: Response; url: string }> {
  let atual = destinoPublico(url);
  for (let salto = 0; salto <= MAX_REDIRECIONAMENTOS; salto++) {
    // Nome público que resolve para endereço interno só aparece consultando o DNS.
    await assertPublicUrl(atual);
    const resposta = await buscar(atual);
    const proximo = resposta.headers.get('location');
    if (resposta.status < 300 || resposta.status >= 400 || !proximo) {
      return { resposta, url: atual };
    }
    await resposta.body?.cancel();
    atual = destinoPublico(proximo, atual);
  }
  throw new Error('O endereço redireciona vezes demais');
}
