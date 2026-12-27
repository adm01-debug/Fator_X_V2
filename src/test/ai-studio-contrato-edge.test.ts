import { describe, expect, it, vi } from 'vitest';
import {
  ACAO_AUDIO,
  ACAO_OCR,
  baixarComoBase64,
  categorias,
  pedidoAudio,
  pedidoClassificacao,
  pedidoImagem,
  pedidoMockup,
  pedidoOcr,
  pedidoTts,
} from '@/lib/aiStudio/contratoEdge';

describe('AI Studio — pedido da tela no contrato da edge', () => {
  it('transcrição manda o áudio em base64 e a ação que a edge aceita', () => {
    const p = pedidoAudio('transcribe', 'QUJD');
    expect(p.fn).toBe('audio-transcribe');
    expect(p.body).toMatchObject({ action: 'transcribe', audio_base64: 'QUJD' });
    // "classificar" não existe na edge; cai em transcribe em vez de 400.
    expect(ACAO_AUDIO.classify).toBe('transcribe');
  });

  it('OCR traduz os nomes da tela (vdu, table_extract) para os da edge', () => {
    expect(pedidoOcr('vdu', 'QUJD').body.action).toBe('describe');
    expect(pedidoOcr('table_extract', 'QUJD').body.action).toBe('extract_table');
    expect(pedidoOcr('ocr', 'QUJD').body).toMatchObject({ action: 'ocr', image_base64: 'QUJD' });
    expect(ACAO_OCR.describe).toBe('describe');
  });

  it('análise de imagem leva cada opção da tela para quem sabe fazer', () => {
    for (const acao of ['classify', 'nsfw_check']) {
      const p = pedidoImagem(acao, 'QUJD');
      expect(p.fn).toBe('image-analysis');
      expect(p.body).toMatchObject({ image_base64: 'QUJD', action: acao });
    }
    // Objetos e recorte saíam como "analyze": a tela recebia uma descrição em texto.
    const mockup = (acao: string) => pedidoImagem(acao, 'QUJD');
    expect(mockup('detect_objects')).toEqual({
      fn: 'product-mockup',
      body: { action: 'segment', image_base64: 'QUJD' },
    });
    expect(mockup('remove_bg')).toEqual({
      fn: 'product-mockup',
      body: { action: 'remove_background', image_base64: 'QUJD' },
    });
  });

  it('mockup manda product_image_base64, não image_url', () => {
    const p = pedidoMockup('generate_mockup', 'QUJD', { prompt: 'mesa de madeira' });
    expect(p.fn).toBe('product-mockup');
    expect(p.body).toMatchObject({
      action: 'generate_mockup',
      product_image_base64: 'QUJD',
      background_prompt: 'mesa de madeira',
    });
    expect(p.body).not.toHaveProperty('image_url');
  });

  it('upscale, segment e inpaint mandam image_base64, que é o que a edge exige', () => {
    for (const acao of ['upscale', 'segment', 'inpaint']) {
      const p = pedidoMockup(acao, 'QUJD');
      expect(p.body).toEqual({ action: acao, image_base64: 'QUJD' });
    }
  });

  it('classificação do texto vai para a nlp-pipeline dentro do limite de 5000', () => {
    const p = pedidoClassificacao('a'.repeat(6000));
    expect(p.fn).toBe('nlp-pipeline');
    expect(p.body.pipeline).toEqual(['sentiment']);
    expect(p.body.text).toHaveLength(5000);
  });

  it('TTS remove action e return_format que a edge não lê', () => {
    const p = pedidoTts('olá', 'pt');
    expect(p.fn).toBe('text-to-speech');
    expect(p.body).toEqual({ text: 'olá', language: 'pt' });
  });

  it('baixarComoBase64 recusa URL inválida e arquivo vazio', async () => {
    await expect(baixarComoBase64('arquivo.mp3')).rejects.toThrow(/URL http/);
    const vazio = vi.fn().mockResolvedValue(new Response(new Uint8Array(), { status: 200 }));
    await expect(baixarComoBase64('https://x/y.mp3', vazio)).rejects.toThrow(/vazio/);
    const ok = vi
      .fn()
      .mockResolvedValue(
        new Response(new Uint8Array([65, 66, 67]), {
          status: 200,
          headers: { 'content-type': 'audio/mpeg' },
        }),
      );
    await expect(baixarComoBase64('https://x/y.mp3', ok)).resolves.toEqual({
      base64: 'QUJD',
      mime: 'audio/mpeg',
    });
  });

  it('categorias normaliza o resultado e respeita a lista permitida', () => {
    const bruto = [{ label: 'Caneca', score: 0.91 }, { label: 'Camiseta', score: 0.4 }, { foo: 1 }];
    expect(categorias(bruto)).toHaveLength(2);
    expect(categorias(bruto, ['caneca'])).toEqual([{ label: 'Caneca', score: 0.91 }]);
  });
});
