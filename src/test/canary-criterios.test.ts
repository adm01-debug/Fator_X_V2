import { describe, expect, it } from 'vitest';
import {
  avaliarCanary,
  descreverFaixa,
  faixaDoUsuario,
  metricasDaVersao,
  percentualInicial,
  separarVersoes,
  MINIMO_DE_EXECUCOES,
  type VersaoPublicada,
} from '@/lib/canary/criterios';

function base(
  over: Partial<Record<'total' | 'erros' | 'p95_ms' | 'csat' | 'version', number | null>> = {},
) {
  return {
    version: 1,
    total: 100,
    erros: 1,
    p95_ms: 800,
    csat: 90,
    ...over,
  } as {
    version: number;
    total: number;
    erros: number;
    p95_ms: number | null;
    csat: number | null;
  };
}

function versao(over: Partial<VersaoPublicada> = {}): VersaoPublicada {
  return {
    version: 1,
    environment: 'production',
    promoted_at: '2026-12-01T00:00:00.000Z',
    created_at: '2026-12-01T00:00:00.000Z',
    total: 100,
    erros: 1,
    p95_ms: 800,
    csat: 90,
    ...over,
  };
}

describe('faixaDoUsuario', () => {
  it('0% manda todos para a estável e 100% para a canary', () => {
    expect(faixaDoUsuario('abc', 0)).toBe('estavel');
    expect(faixaDoUsuario('abc', 100)).toBe('canary');
  });

  it('a mesma chave cai sempre na mesma faixa', () => {
    const primeira = faixaDoUsuario('usuario-1', 37);
    for (let i = 0; i < 20; i += 1) {
      expect(faixaDoUsuario('usuario-1', 37)).toBe(primeira);
    }
  });

  it('sem chave (sessão anônima) não entra na canary', () => {
    expect(faixaDoUsuario(null, 50)).toBe('estavel');
  });
});

describe('hashEstavel', () => {
  it('distribui 1000 chaves sem concentrar tudo numa faixa', () => {
    let canary = 0;
    for (let i = 0; i < 1000; i += 1) {
      if (faixaDoUsuario(`user-${i}`, 30) === 'canary') canary += 1;
    }
    expect(canary).toBeGreaterThan(200);
    expect(canary).toBeLessThan(400);
  });
});

describe('avaliarCanary', () => {
  it('canary com métricas parecidas é liberado', () => {
    const r = avaliarCanary(
      metricasDaVersao(base({ erros: 1 })),
      metricasDaVersao(base({ erros: 1 })),
    );
    expect(r.saudavel).toBe(true);
    expect(r.criterios.every((c) => !c.violado)).toBe(true);
  });

  it('error rate acima de 2x com folga de 5 p.p. reprova', () => {
    const r = avaliarCanary(
      metricasDaVersao(base({ erros: 40 })),
      metricasDaVersao(base({ erros: 2 })),
    );
    expect(r.saudavel).toBe(false);
    expect(r.criterios.find((c) => c.chave === 'erro')?.violado).toBe(true);
  });

  it('diferença pequena de error rate não reprova', () => {
    const r = avaliarCanary(
      metricasDaVersao(base({ erros: 4 })),
      metricasDaVersao(base({ erros: 2 })),
    );
    expect(r.criterios.find((c) => c.chave === 'erro')?.violado).toBe(false);
  });

  it('p95 acima de 1.5x com 200ms de folga reprova', () => {
    const r = avaliarCanary(
      metricasDaVersao(base({ p95_ms: 2000 })),
      metricasDaVersao(base({ p95_ms: 800 })),
    );
    expect(r.criterios.find((c) => c.chave === 'latencia')?.violado).toBe(true);
  });

  it('queda de CSAT maior que 10 pontos reprova', () => {
    const r = avaliarCanary(
      metricasDaVersao(base({ csat: 70 })),
      metricasDaVersao(base({ csat: 90 })),
    );
    expect(r.criterios.find((c) => c.chave === 'csat')?.violado).toBe(true);
  });

  it('sem CSAT nos dois lados não reprova por CSAT', () => {
    const r = avaliarCanary(
      metricasDaVersao(base({ csat: null })),
      metricasDaVersao(base({ csat: null })),
    );
    expect(r.criterios.find((c) => c.chave === 'csat')?.violado).toBe(false);
  });

  it('amostra pequena nunca é declarada saudável', () => {
    const r = avaliarCanary(
      metricasDaVersao(base({ total: MINIMO_DE_EXECUCOES - 1 })),
      metricasDaVersao(base()),
    );
    expect(r.saudavel).toBe(false);
    expect(r.motivo).toContain('mínimo');
  });
});

describe('separarVersoes', () => {
  it('a promovida mais recente é a estável e a maior posterior é a canary', () => {
    const { estavel, canary } = separarVersoes([
      versao({ version: 5 }),
      versao({ version: 4, promoted_at: '2026-12-05T00:00:00.000Z' }),
      versao({ version: 3, promoted_at: '2026-11-01T00:00:00.000Z' }),
    ]);
    expect(estavel?.version).toBe(4);
    expect(canary?.version).toBe(5);
  });

  it('sem promovida usa a segunda maior como estável', () => {
    const { estavel, canary } = separarVersoes([
      versao({ version: 2, environment: 'staging', promoted_at: null }),
      versao({ version: 1, environment: 'staging', promoted_at: null }),
    ]);
    expect(estavel?.version).toBe(1);
    expect(canary?.version).toBe(2);
  });

  it('com uma versão só não há par', () => {
    const { canary } = separarVersoes([versao({ version: 1 })]);
    expect(canary).toBeNull();
  });
});

describe('percentualInicial', () => {
  it('sem par devolve 0', () => {
    expect(percentualInicial(null, versao())).toBe(0);
  });

  it('reflete a proporção já observada', () => {
    expect(percentualInicial(versao({ total: 25 }), versao({ total: 75 }))).toBe(25);
  });
});

describe('descreverFaixa', () => {
  it('explica cada faixa', () => {
    expect(descreverFaixa('canary')).toContain('canary');
    expect(descreverFaixa('estavel')).toContain('estável');
    expect(descreverFaixa('sem-trafego')).toBe('Não há versão recebendo tráfego.');
  });
});
