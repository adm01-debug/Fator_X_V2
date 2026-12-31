/**
 * llm-gateway: tempo máximo por tipo de chamada (etapa 037).
 *
 * Antes havia um 60 s fixo para toda chamada. Texto que trava 60 s deixa o usuário
 * esperando sem aviso; imagem legítima pode passar de 60 s. O teto agora vem do tipo,
 * e o chamador só pode encolher, nunca esticar.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (p: string) => readFileSync(join(process.cwd(), p), 'utf8').replace(/\/\/.*$/gm, '');
const TIPOS = ler('supabase/functions/llm-gateway/types.ts');
const GW = ler('supabase/functions/llm-gateway/index.ts');

describe('llm-gateway: teto por tipo de chamada', () => {
  it('texto corta antes de imagem e voz', () => {
    expect(TIPOS).toMatch(/texto: 45_000/);
    expect(TIPOS).toMatch(/imagem: 90_000/);
    expect(TIPOS).toMatch(/voz: 60_000/);
  });

  it('nenhum provedor usa mais o número mágico fixo', () => {
    for (const p of ['openai', 'anthropic', 'lovable', 'openrouter']) {
      const fonte = ler(`supabase/functions/llm-gateway/providers/${p}.ts`);
      expect(fonte).not.toMatch(/timeoutMs: 60_000/);
      expect(fonte).toMatch(/timeoutMs: params\.timeoutMs \?\? TETO_POR_TIPO\.texto/);
    }
  });

  it('o chamador só encolhe o teto do tipo', () => {
    expect(GW).toMatch(/Math\.min\(pedido, teto\)/);
  });

  it('reconhece imagem e voz pela marca do pedido, com texto como padrão', () => {
    expect(TIPOS).toMatch(/marca\.includes\('image'\)/);
    expect(TIPOS).toMatch(/marca\.includes\('audio'\)/);
    expect(TIPOS).toMatch(/return 'texto';/);
  });
});
