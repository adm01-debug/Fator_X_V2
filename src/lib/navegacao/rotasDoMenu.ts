/**
 * Qual item do menu está aceso para um caminho.
 *
 * A regra antiga (`pathname.startsWith(url)`) acendia vários itens ao mesmo
 * tempo, porque quase todo endereço do menu começa com outro (`/agents` e
 * `/agents/installed-skills`). Aqui vence sempre o item mais específico — o
 * endereço mais longo que seja igual ao caminho ou um prefixo dele terminado
 * em barra.
 */
export function itemDeMenuAtivo<T extends { url: string }>(
  itens: readonly T[],
  pathname: string,
): T | undefined {
  const caminho = pathname.replace(/\/+$/, '') || '/';
  let vencedor: T | undefined;
  for (const item of itens) {
    const alvo = item.url.replace(/\/+$/, '') || '/';
    const combina =
      alvo === '/' ? caminho === '/' : caminho === alvo || caminho.startsWith(`${alvo}/`);
    if (!combina) continue;
    if (!vencedor || alvo.length > (vencedor.url.replace(/\/+$/, '') || '/').length)
      vencedor = item;
  }
  return vencedor;
}
