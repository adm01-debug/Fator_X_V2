/** Mensagem do Slack como `conversations.history` devolve. */
export interface MensagemDoSlack {
  ts: string;
  user?: string;
  text?: string;
  subtype?: string;
  bot_id?: string;
}

export interface PaginaDoHistorico {
  mensagens: MensagemDoSlack[];
  /** Cursor da próxima página, ou `undefined` quando a janela acabou. */
  proximo?: string;
}

export type LerPagina = (janela: {
  oldest: string;
  latest?: string;
  cursor?: string;
}) => Promise<PaginaDoHistorico>;

/** `conversations.history` aceita ~50 chamadas por minuto. */
const MAX_PAGINAS = 40;
const PAGINAS_POR_JANELA = 10;

const porTs = (a: MensagemDoSlack, b: MensagemDoSlack) => Number(a.ts) - Number(b.ts);

/**
 * Lê as `max` mensagens MAIS ANTIGAS depois de `desde`, em ordem crescente.
 *
 * O Slack pagina do mais novo para o mais antigo. Parar nas primeiras `max` e avançar o ponteiro
 * para a mais nova descartava, para sempre, tudo que ficou no meio. Aqui a janela é percorrida até
 * o fim guardando só o trecho mais antigo; se o histórico não couber em `PAGINAS_POR_JANELA`, a
 * janela é cortada pela metade do tempo, em busca binária entre o ponteiro e o ponto alcançado. O
 * que sobrar depois das `max` entra na próxima execução.
 */
export async function lerMaisAntigas(
  lerPagina: LerPagina,
  desde: string,
  max: number,
): Promise<{ mensagens: MensagemDoSlack[]; restam: boolean }> {
  let oldest = desde;
  let latest: string | undefined;
  /** `ts` mais antigo alcançado numa janela que não coube: existe mensagem ali. */
  let alcancado = 0;
  let paginas = 0;
  // Metade do intervalo; quando ele fica menor que um minuto, vai até a mensagem alcançada.
  const metade = () => {
    const inicio = Number(oldest);
    const intervalo = alcancado - inicio;
    return (intervalo > 60 ? inicio + intervalo / 2 : alcancado + 0.000001).toFixed(6);
  };

  while (paginas < MAX_PAGINAS) {
    let cursor: string | undefined;
    let antigas: MensagemDoSlack[] = [];
    let descartou = false;
    let terminou = false;

    for (let p = 0; p < PAGINAS_POR_JANELA && paginas < MAX_PAGINAS; p++) {
      const pagina = await lerPagina({ oldest, latest, cursor });
      paginas++;
      const juntas = [...antigas, ...pagina.mensagens].sort(porTs);
      if (juntas.length > max) descartou = true;
      antigas = juntas.slice(0, max);
      cursor = pagina.proximo;
      if (!cursor) {
        terminou = true;
        break;
      }
    }

    if (terminou && (antigas.length > 0 || latest === undefined)) {
      return { mensagens: antigas, restam: descartou || latest !== undefined };
    }
    if (terminou) {
      // Nada nesta metade: a parte vazia fica para trás.
      oldest = latest as string;
      latest = metade();
      continue;
    }
    if (antigas.length === 0) break;
    alcancado = Number(antigas[0].ts);
    latest = metade();
  }
  throw new Error('Histórico grande demais para uma execução; a próxima tenta de novo');
}
