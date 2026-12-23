import { describe, expect, it } from 'vitest';
import { podeVerRota } from '@/lib/navegacao/permissoesMenu';

describe('Menu lateral respeita permissão (D1-R06, B1-I32)', () => {
  it('esconde a rota quando o usuário não tem a permissão exigida', () => {
    const semNada = () => false;
    expect(podeVerRota('/agents', semNada)).toBe(false);
    expect(podeVerRota('/security/secrets-rotation', semNada)).toBe(false);
    expect(podeVerRota('/billing', semNada)).toBe(false);
  });

  it('mostra a rota quando o usuário tem a permissão', () => {
    const tudo = () => true;
    expect(podeVerRota('/agents', tudo)).toBe(true);
    expect(podeVerRota('/knowledge', tudo)).toBe(true);
  });

  it('rota sem permissão declarada aparece para todos', () => {
    const semNada = () => false;
    expect(podeVerRota('/', semNada)).toBe(true);
    expect(podeVerRota('/ai-studio', semNada)).toBe(true);
  });

  it('consulta pela permissão da rota e não pelo caminho', () => {
    const pedidas: unknown[] = [];
    const can = (p: unknown) => {
      pedidas.push(p);
      return true;
    };
    podeVerRota('/traces', can as never);
    expect(pedidas).toEqual(['monitoring.traces']);
  });
});
