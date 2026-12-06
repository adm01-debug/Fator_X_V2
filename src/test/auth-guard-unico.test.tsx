/**
 * Etapa 289 do `docs/qa/04-PLANO.md` (GUARD-01).
 *
 * Havia duas guardas de autenticacao: o layout route `AuthGuardLayout` (o que roda) e
 * um wrapper `AuthGuard` que ninguem importava. Comentarios ainda apontavam para o
 * morto como se fosse o mecanismo real -- quem lesse envolveria uma rota num guard que
 * nao monta o layout, e a troca de providers degradaria para "deslogado" em silencio.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const ler = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

describe('uma única guarda de autenticação (etapa 289)', () => {
  it('o wrapper órfão não existe mais', () => {
    expect(fs.existsSync(path.join(ROOT, 'src/components/layout/AuthGuard.tsx'))).toBe(false);
  });

  it('nenhum arquivo importa o wrapper removido', () => {
    const alvos = ['src/App.tsx', 'src/contexts/AuthContext.tsx', 'e2e/visual.spec.ts'];
    for (const alvo of alvos) {
      const texto = ler(alvo);
      expect(texto).not.toMatch(/import\s*\{[^}]*\bAuthGuard\b(?!Layout)[^}]*\}/);
    }
  });

  it('a guarda que roda continua no lugar, como layout route', () => {
    const app = ler('src/App.tsx');
    expect(app).toContain('function AuthGuardLayout');
    expect(app).toContain('<Route element={<AuthGuardLayout />}>');
  });

  it('os comentários apontam para o AuthGuardLayout, não para o morto', () => {
    const ctx = ler('src/contexts/AuthContext.tsx');
    expect(ctx).toContain('AuthGuardLayout');
    expect(ctx).not.toContain('use AuthGuard.');
    expect(ler('e2e/visual.spec.ts')).toContain('AuthGuardLayout');
  });
});
