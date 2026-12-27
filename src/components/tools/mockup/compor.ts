/** Junta fundo, produto recortado e logo numa imagem só, no navegador. */

export interface Medida {
  w: number;
  h: number;
}
export interface Caixa extends Medida {
  x: number;
  y: number;
}

/** Maior tamanho que cabe no limite sem deformar. */
function encaixar(item: Medida, limite: Medida): Medida {
  const escala = Math.min(limite.w / item.w, limite.h / item.h);
  return { w: item.w * escala, h: item.h * escala };
}

/** Produto apoiado na parte de baixo do cenário; logo no centro do produto, com um terço da largura dele. */
export function posicoes(tela: Medida, produto: Medida, logo: Medida | null, comFundo: boolean) {
  const p = comFundo ? encaixar(produto, { w: tela.w * 0.7, h: tela.h * 0.7 }) : produto;
  const caixaProduto: Caixa = comFundo
    ? { ...p, x: (tela.w - p.w) / 2, y: tela.h * 0.9 - p.h }
    : { ...p, x: 0, y: 0 };
  if (!logo) return { produto: caixaProduto, logo: null };
  const l = encaixar(logo, { w: p.w / 3, h: p.h / 3 });
  return {
    produto: caixaProduto,
    logo: {
      ...l,
      x: caixaProduto.x + (p.w - l.w) / 2,
      y: caixaProduto.y + (p.h - l.h) / 2,
    } as Caixa,
  };
}

async function carregar(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

const medida = (img: HTMLImageElement): Medida => ({ w: img.naturalWidth, h: img.naturalHeight });

/** Recebe `data:`/`blob:` e devolve o PNG final em `data:`. */
export async function comporMockup(partes: {
  produto: string;
  fundo?: string;
  logo?: string;
}): Promise<string> {
  const [produto, fundo, logo] = await Promise.all([
    carregar(partes.produto),
    partes.fundo ? carregar(partes.fundo) : null,
    partes.logo ? carregar(partes.logo) : null,
  ]);
  const tela = medida(fundo ?? produto);
  const canvas = document.createElement('canvas');
  canvas.width = tela.w;
  canvas.height = tela.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Este navegador não conseguiu montar a imagem final');
  if (fundo) ctx.drawImage(fundo, 0, 0, tela.w, tela.h);
  const caixas = posicoes(tela, medida(produto), logo && medida(logo), !!fundo);
  const { x, y, w, h } = caixas.produto;
  ctx.drawImage(produto, x, y, w, h);
  if (logo && caixas.logo) {
    ctx.drawImage(logo, caixas.logo.x, caixas.logo.y, caixas.logo.w, caixas.logo.h);
  }
  return canvas.toDataURL('image/png');
}
