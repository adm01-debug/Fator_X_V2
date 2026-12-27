/** Teto por chamada do TTS (`openai/tts-1` aceita 4096 caracteres). */
export const MAX_CARACTERES_POR_BLOCO = 4000;

/**
 * Divide o roteiro em blocos que cabem numa chamada de voz, cortando em parágrafo; parágrafo maior
 * que o teto é cortado em fim de frase e, em último caso, em espaço. Nada do texto é descartado.
 */
export function dividirRoteiro(roteiro: string, max = MAX_CARACTERES_POR_BLOCO): string[] {
  const blocos: string[] = [];
  let atual = '';
  const fecha = () => {
    if (atual.trim()) blocos.push(atual.trim());
    atual = '';
  };
  for (const paragrafo of roteiro.split(/\n\s*\n/)) {
    let resto = paragrafo.trim();
    while (resto) {
      const junto = atual ? `${atual}\n\n${resto}` : resto;
      if (junto.length <= max) {
        atual = junto;
        break;
      }
      if (atual) {
        fecha();
        continue;
      }
      const janela = resto.slice(0, max);
      const frase = Math.max(
        janela.lastIndexOf('. '),
        janela.lastIndexOf('! '),
        janela.lastIndexOf('? '),
      );
      const espaco = janela.lastIndexOf(' ');
      const corte = frase > 0 ? frase + 1 : espaco > 0 ? espaco : max;
      atual = resto.slice(0, corte);
      resto = resto.slice(corte).trim();
      fecha();
    }
  }
  fecha();
  return blocos;
}
