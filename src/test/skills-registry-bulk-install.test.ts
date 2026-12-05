import { describe, it, expect } from 'vitest';
import {
  normalizeSkillIdList,
  normalizeSkillIdListDetailed,
  MAX_BULK_INSTALL,
} from '@/services/skillsRegistryService';
import { simulateCurrentBulkInstall } from '@/services/skillsSimulationService';

describe('normalizeSkillIdList', () => {
  it('remove duplicatas, vazios e não-strings', () => {
    expect(normalizeSkillIdList(['a', 'a', ' b ', '', '   ', 42, null, undefined])).toEqual([
      'a',
      'b',
    ]);
  });
  it('aplica limite máximo', () => {
    const many = Array.from({ length: MAX_BULK_INSTALL + 30 }, (_, i) => `s${i}`);
    expect(normalizeSkillIdList(many)).toHaveLength(MAX_BULK_INSTALL);
  });
  it('lista vazia é no-op', () => {
    expect(normalizeSkillIdList([])).toEqual([]);
  });
});

describe('bulk install — semântica idempotente', () => {
  it('reinstalar skill já instalada não falha e não duplica', () => {
    expect(simulateCurrentBulkInstall(['s1'], ['s1'])).toEqual({
      inserted: [],
      skipped: ['s1'],
      failed: false,
    });
  });
  it('colisão parcial não bloqueia as inéditas', () => {
    const r = simulateCurrentBulkInstall(['s1'], ['s1', 's2']);
    expect(r.inserted).toEqual(['s2']);
    expect(r.failed).toBe(false);
  });
  it('lote com id repetido instala uma vez', () => {
    expect(simulateCurrentBulkInstall([], ['s1', 's1']).inserted).toEqual(['s1']);
  });
});

// Etapa 202: o teto existia so no navegador e cortava em silencio — com 250 ids
// pedidos, 150 eram jogados fora e a UI dizia "instaladas 100, ignoradas 0".
describe('etapa 202 — o excedente do teto por lote nao some calado', () => {
  const pedido = Array.from({ length: MAX_BULK_INSTALL + 150 }, (_, i) => `s${i}`);

  it('normalizeSkillIdListDetailed devolve os aceitos E os recusados', () => {
    const { accepted, rejected } = normalizeSkillIdListDetailed(pedido);
    expect(accepted).toHaveLength(MAX_BULK_INSTALL);
    expect(rejected).toHaveLength(150);
    expect(accepted.length + rejected.length).toBe(pedido.length);
  });

  it('nada e perdido: aceitos + recusados reproduzem o pedido inteiro', () => {
    const { accepted, rejected } = normalizeSkillIdListDetailed(pedido);
    expect([...accepted, ...rejected]).toEqual(pedido);
  });

  it('recusados nao incluem duplicata nem vazio (so o excedente real)', () => {
    const lista = [...pedido, '', 's0', '   '];
    const { accepted, rejected } = normalizeSkillIdListDetailed(lista);
    expect(accepted).toHaveLength(MAX_BULK_INSTALL);
    expect(rejected).toHaveLength(150);
  });

  it('abaixo do teto nao ha recusa', () => {
    const { accepted, rejected } = normalizeSkillIdListDetailed(['a', 'b']);
    expect(accepted).toEqual(['a', 'b']);
    expect(rejected).toEqual([]);
  });
});
