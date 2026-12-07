/**
 * `src` de <img> so aceita blob: (URL.createObjectURL) ou data:image. Um `data:text/html`
 * ou esquema desconhecido apontado por `preview` faria o navegador avaliar conteudo do arquivo.
 */
export function isSafePreviewUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  if (url.startsWith('blob:')) return true;
  return /^data:image\/(?:png|jpe?g|gif|webp|avif|svg\+xml);/i.test(url);
}
