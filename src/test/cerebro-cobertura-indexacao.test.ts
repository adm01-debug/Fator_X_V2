/** A saúde do Cérebro é a fração de chunks ativos com embedding, não um placar por volume. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getHealthScore } from '@/services/cerebroService';

const db = vi.hoisted(() => ({ ativos: 0, comEmbedding: 0 }));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: () => {
      const filtros: string[] = [];
      const builder = {
        select: () => builder,
        eq: (coluna: string) => (filtros.push(coluna), builder),
        then: (ok: (v: unknown) => unknown) => {
          const count = filtros.includes('embedding_status')
            ? db.comEmbedding
            : filtros.includes('is_active')
              ? db.ativos
              : 500;
          return Promise.resolve({ count, error: null }).then(ok);
        },
      };
      return builder;
    },
  },
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

beforeEach(() => {
  db.ativos = 0;
  db.comEmbedding = 0;
});

describe('getHealthScore', () => {
  it('mede a cobertura de embedding dos chunks ativos', async () => {
    db.ativos = 200;
    db.comEmbedding = 50;
    expect((await getHealthScore()).score).toBe(25);
  });

  it('sem chunk ativo não inventa nota', async () => {
    expect((await getHealthScore()).score).toBeNull();
  });
});
