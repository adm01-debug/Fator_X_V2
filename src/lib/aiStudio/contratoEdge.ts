/**
 * Traduz o que a tela do AI Studio pede para o que cada edge realmente aceita.
 *
 * As edges de áudio, OCR e imagem trabalham com o arquivo em base64; a tela só
 * oferece URL. Sem esta tradução o pedido morria em 400 ou voltava vazio.
 * `montarPedido` é puro (sem rede) para poder ser testado.
 */

/** Ação pedida pela tela → ação aceita pela edge. */
export const ACAO_AUDIO: Record<string, 'transcribe' | 'translate'> = {
  transcribe: 'transcribe',
  translate: 'translate',
  classify: 'transcribe',
};

/** Ação pedida pela tela → ação aceita pela edge de OCR. */
export const ACAO_OCR: Record<string, 'ocr' | 'describe' | 'extract_table' | 'extract_fields'> = {
  ocr: 'ocr',
  describe: 'describe',
  vdu: 'describe',
  table_extract: 'extract_table',
  extract_table: 'extract_table',
  extract_fields: 'extract_fields',
};

/** Ação pedida pela tela → ação aceita pela edge do mockup. */
export const ACAO_MOCKUP = ['generate_mockup', 'upscale', 'inpaint', 'segment'] as const;
export type AcaoMockup = (typeof ACAO_MOCKUP)[number];

/** Ações aceitas pela edge de análise de imagem. */
export const ACAO_IMAGEM = ['analyze', 'classify', 'nsfw_check'] as const;

const ACAO_IMAGEM_TELA: Record<string, (typeof ACAO_IMAGEM)[number]> = {
  classify: 'classify',
  nsfw_check: 'nsfw_check',
  analyze: 'analyze',
};

/** Ações da aba Imagem que devolvem recorte ou lista de objetos: quem faz é a edge de mockup. */
const ACAO_IMAGEM_NO_MOCKUP: Record<string, string> = {
  detect_objects: 'segment',
  remove_bg: 'remove_background',
};

export interface PedidoEdge {
  fn: string;
  body: Record<string, unknown>;
}

/**
 * Baixa um arquivo remoto e devolve base64. Necessário porque as edges leem o
 * arquivo em memória e não buscam URL em alguns caminhos.
 */
export async function baixarComoBase64(
  url: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ base64: string; mime: string }> {
  const alvo = url.trim();
  if (!/^https?:\/\//i.test(alvo)) throw new Error('Informe uma URL http(s) válida.');
  const resp = await fetchImpl(alvo);
  if (!resp.ok) throw new Error(`Não foi possível baixar o arquivo (HTTP ${resp.status}).`);
  const buf = new Uint8Array(await resp.arrayBuffer());
  if (buf.length === 0) throw new Error('O arquivo baixado está vazio.');
  let bin = '';
  const bloco = 0x8000;
  for (let i = 0; i < buf.length; i += bloco) {
    bin += String.fromCharCode(...buf.subarray(i, i + bloco));
  }
  return {
    base64: btoa(bin),
    mime: resp.headers.get('content-type') || 'application/octet-stream',
  };
}

/** Ação de transcrição de áudio. */
export function pedidoAudio(acao: string, audioBase64: string, format = 'text'): PedidoEdge {
  const acaoEdge = ACAO_AUDIO[acao] ?? 'transcribe';
  return { fn: 'audio-transcribe', body: { action: acaoEdge, audio_base64: audioBase64, format } };
}

/**
 * Classificação (sentimento/urgência) do texto transcrito: a edge de áudio só
 * transcreve. A `nlp-pipeline` aceita no máximo 5000 caracteres.
 */
export function pedidoClassificacao(texto: string): PedidoEdge {
  return { fn: 'nlp-pipeline', body: { text: texto.slice(0, 5000), pipeline: ['sentiment'] } };
}

/** Ação de TTS: a edge devolve o áudio binário, não JSON com `audio_base64`. */
export function pedidoTts(texto: string, language: string): PedidoEdge {
  return { fn: 'text-to-speech', body: { text: texto, language } };
}

/** Ação de OCR. */
export function pedidoOcr(
  acao: string,
  imageBase64: string,
  extra: Record<string, unknown> = {},
): PedidoEdge {
  const acaoEdge = ACAO_OCR[acao] ?? 'ocr';
  return { fn: 'doc-ocr', body: { action: acaoEdge, image_base64: imageBase64, ...extra } };
}

/** Ação de análise de imagem. */
export function pedidoImagem(acao: string, imageBase64: string, prompt?: string): PedidoEdge {
  const noMockup = ACAO_IMAGEM_NO_MOCKUP[acao];
  if (noMockup) {
    return { fn: 'product-mockup', body: { action: noMockup, image_base64: imageBase64 } };
  }
  const acaoEdge = ACAO_IMAGEM_TELA[acao] ?? 'analyze';
  return {
    fn: 'image-analysis',
    body: { action: acaoEdge, image_base64: imageBase64, ...(prompt ? { prompt } : {}) },
  };
}

/**
 * Ação de mockup de produto. Só `generate_mockup` lê `product_image_base64`;
 * upscale, inpaint e segment exigem `image_base64`.
 */
export function pedidoMockup(
  acao: string,
  imageBase64: string,
  opcoes: { prompt?: string; nome?: string } = {},
): PedidoEdge {
  const acaoEdge = (ACAO_MOCKUP as readonly string[]).includes(acao) ? acao : 'generate_mockup';
  const campo = acaoEdge === 'generate_mockup' ? 'product_image_base64' : 'image_base64';
  const body: Record<string, unknown> = { action: acaoEdge, [campo]: imageBase64 };
  if (opcoes.prompt) body.background_prompt = opcoes.prompt;
  if (opcoes.nome) body.product_name = opcoes.nome;
  return { fn: 'product-mockup', body };
}

/** Extrai as categorias (lista com score) de uma análise de imagem. */
export function categorias(
  imagem: unknown,
  permitidas?: string[],
): Array<{ label: string; score: number }> {
  const lista = Array.isArray(imagem) ? imagem : [];
  const normalizadas = lista
    .map((item) => {
      const r = item as { label?: unknown; score?: unknown };
      return { label: String(r?.label ?? ''), score: Number(r?.score ?? 0) };
    })
    .filter((c) => c.label !== '' && Number.isFinite(c.score));
  if (!permitidas || permitidas.length === 0) return normalizadas;
  const alvo = new Set(permitidas.map((c) => c.toLowerCase()));
  return normalizadas.filter((c) => alvo.has(c.label.toLowerCase()));
}
