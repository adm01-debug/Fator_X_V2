/**
 * Lê uma consulta inteira, página a página.
 *
 * O PostgREST corta a resposta no teto de linhas do servidor (1.000) sem avisar, mesmo com um
 * `.limit()` maior: quem soma o resultado estaria somando um recorte e chamando de total.
 *
 * A consulta precisa de ordenação estável (desempate por `id`), senão a mesma linha pode
 * aparecer em duas páginas.
 */
const LINHAS_POR_PAGINA = 1000;

export interface LeituraEmPaginas<T> {
  linhas: T[];
  /** `false` = parou em `maximoDeLinhas` e ainda pode haver linha no banco. */
  completo: boolean;
}

export async function buscarEmPaginas<T>(
  pagina: (
    de: number,
    ate: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  maximoDeLinhas = Number.POSITIVE_INFINITY,
): Promise<LeituraEmPaginas<T>> {
  const linhas: T[] = [];
  while (linhas.length < maximoDeLinhas) {
    const de = linhas.length;
    const tamanho = Math.min(LINHAS_POR_PAGINA, maximoDeLinhas - de);
    const { data, error } = await pagina(de, de + tamanho - 1);
    if (error) throw error;
    const lidas = data ?? [];
    linhas.push(...lidas);
    if (lidas.length < tamanho) return { linhas, completo: true };
  }
  return { linhas, completo: false };
}
