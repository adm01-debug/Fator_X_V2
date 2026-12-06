import { describe, it, expect, vi, beforeEach } from 'vitest';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));
vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import { analyzeImage } from '@/services/visionService';

describe('visionService - contrato com a edge image-analysis', () => {
  beforeEach(() => invoke.mockReset());

  it('envia action=analyze e a imagem para a edge image-analysis', async () => {
    invoke.mockResolvedValue({ data: { result: { analysis: 'um gato' } }, error: null });
    const r = await analyzeImage({ imageUrl: 'https://exemplo.com/foto.png', prompt: 'descreva' });
    expect(r.analysis).toBe('um gato');
    expect(invoke).toHaveBeenCalledWith('image-analysis', {
      body: expect.objectContaining({
        action: 'analyze',
        image_url: 'https://exemplo.com/foto.png',
        prompt: 'descreva',
      }),
    });
  });

  it('falha quando a edge retorna erro em vez de devolver dado inventado', async () => {
    invoke.mockResolvedValue({ data: null, error: { message: 'modelo indisponivel' } });
    await expect(analyzeImage({ imageUrl: 'https://exemplo.com/x.png' })).rejects.toThrow(
      'modelo indisponivel',
    );
  });

  it('recusa chamada sem imagem', async () => {
    await expect(analyzeImage({})).rejects.toThrow();
    expect(invoke).not.toHaveBeenCalled();
  });
});
