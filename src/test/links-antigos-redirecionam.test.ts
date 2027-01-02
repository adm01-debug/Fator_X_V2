/**
 * Endereços que existiam até a #363 e saíram do App.tsx sem redirecionamento: link salvo caía em
 * "página não encontrada". O redirecionamento fica na hospedagem e o destino precisa existir.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const { redirects } = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
  redirects: Array<{ source: string; destination: string }>;
};
const APP = readFileSync('src/App.tsx', 'utf8');

describe('links antigos', () => {
  it.each(['/builder', '/agent-builder', '/super-cerebro/n/:notebookId/note/:noteId'])(
    '%s vai para uma rota que existe',
    (origem) => {
      const regra = redirects.find((r) => r.source === origem);
      expect(regra).toBeDefined();
      expect(APP).toContain(`path="${regra?.destination}"`);
    },
  );

  it('não captura rota viva', () => {
    for (const r of redirects) expect(APP).not.toContain(`path="${r.source}"`);
  });
});
