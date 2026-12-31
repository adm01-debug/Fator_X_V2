// canaryService gravava agents.config.canary.traffic e a tela anunciava o
// percentual, mas nenhum runtime lia o documento: todas as execucoes saiam
// com a versao estavel. O teste prova a decisao de coorte do llm-gateway.
import { describe, expect, it } from 'vitest';
import { decidirCanary, fatiaDaCoorte } from '../../supabase/functions/_shared/canaryCoorte.ts';

describe('fatiaDaCoorte', () => {
  it('e estavel para a mesma sessao', () => {
    expect(fatiaDaCoorte('sessao-42')).toBe(fatiaDaCoorte('sessao-42'));
  });

  it('fica sempre entre 0 e 99', () => {
    for (const s of ['a', 'sessao-1', 'x'.repeat(200), '']) {
      const v = fatiaDaCoorte(s);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(100);
    }
  });
});

describe('decidirCanary', () => {
  it('sem canary configurado devolve a estavel', () => {
    const r = decidirCanary(null, 7, 'sess-1');
    expect(r.canary).toBe(false);
    expect(r.candidata).toBeNull();
  });

  it('traffic 100 nao e canary: e a propria producao', () => {
    expect(decidirCanary({ traffic: 100, candidate_version: 8 }, 7, 'sess-1').canary).toBe(false);
  });

  it('depois do rollback a candidata nao recebe trafego', () => {
    const cfg = { traffic: 50, candidate_version: 8, rolled_back_at: '2026-12-30T00:00:00Z' };
    expect(decidirCanary(cfg, 7, 'sess-1').canary).toBe(false);
  });

  it('candidata mais nova que a estavel nao roteia', () => {
    const cfg = { traffic: 50, candidate_version: 7 };
    expect(decidirCanary(cfg, 7, 'sess-1').canary).toBe(false);
  });

  it('sem sessao nao sorteia coorte', () => {
    const cfg = { traffic: 50, candidate_version: 8 };
    expect(decidirCanary(cfg, 7, null).canary).toBe(false);
  });

  it('entrega a candidata para a fatia sorteada, e so para ela', async () => {
    const cfg = { traffic: 30, candidate_version: 8 };
    let dentro = 0;
    let fora = 0;
    for (let i = 0; i < 400; i++) {
      const r = decidirCanary(cfg, 7, 'sess-' + i);
      if (r.canary) {
        dentro++;
        expect(r.candidata).toBe(8);
      } else {
        fora++;
        expect(r.candidata).toBeNull();
      }
    }
    expect(dentro).toBeGreaterThan(60);
    expect(fora).toBeGreaterThan(60);
  });
});
