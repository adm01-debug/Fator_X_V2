/**
 * Etapa 259 — skills: o que é listagem pagina, o que é contagem leva teto com
 * sinal, e o que é **escrita** (o rebuild) lê o catálogo inteiro em páginas.
 *
 * O caso que justifica o teste é o último: `rebuildTemplateSkillLinks` apaga e
 * recria `template_skill_links`. Se a leitura do registro não cobrisse a tabela,
 * o rebuild apagaria o vínculo de toda skill que ele não viu. Por isso o mock
 * recorta pelo `range()` recebido em vez de devolver tudo de uma vez.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

interface SkillRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  tags: string[];
  category: string;
  department: string | null;
  install_count: number;
  is_public: boolean;
}

const state = {
  registry: [] as SkillRow[],
  ranges: [] as Array<[number, number]>,
  limits: [] as number[],
  counts: {} as Record<string, number>,
  selects: [] as string[],
  rows: [] as unknown[],
  upserted: 0,
};

function skill(i: number): SkillRow {
  return {
    id: `00000000-0000-4000-9000-${String(i).padStart(12, '0')}`,
    name: `Skill ${i}`,
    slug: `skill-${i}`,
    description: `Skill número ${i} de vendas e prospecção outbound.`,
    tags: ['vendas', 'crm'],
    category: 'sales',
    department: 'vendas',
    install_count: i,
    is_public: true,
  };
}

vi.mock('@/integrations/supabase/externalClient', () => {
  function builder(table: string) {
    const b: Record<string, unknown> = {};
    const self = () => b;
    b.select = (cols: string) => {
      state.selects.push(`${table}:${cols}`);
      return b;
    };
    b.eq = self;
    b.is = self;
    b.not = self;
    b.in = self;
    b.order = self;
    b.limit = (n: number) => {
      state.limits.push(n);
      return b;
    };
    b.range = (from: number, to: number) => {
      state.ranges.push([from, to]);
      return Promise.resolve({
        data: state.registry.slice(from, to + 1),
        error: null,
        count: state.registry.length,
      });
    };
    // listagens simples resolvem por `.limit()` ou pelo próprio encadeamento
    b.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
      Promise.resolve({
        data: state.rows,
        error: null,
        count: state.counts[table] ?? state.rows.length,
      }).then(res, rej);
    b.upsert = () => {
      state.upserted += 1;
      return b;
    };
    b.delete = self;
    return b;
  }
  return { supabaseExternal: { from: (t: string) => builder(t) } };
});

vi.mock('@/lib/inquilino', () => ({
  carimboDoInquilino: async (ws?: string | null) => ({ workspace_id: ws ?? 'ws1', user_id: 'u1' }),
}));
vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { rebuildTemplateSkillLinks } from '@/services/templateSkillLinkService';
import { fetchSkillDemand, SKILL_DEMAND_CAP } from '@/services/skillDemandService';
import { getDepartmentCoverage } from '@/services/skillHarvestService';

describe('etapa 259 — tetos e paginação do subdomínio de skills', () => {
  beforeEach(() => {
    state.registry = [];
    state.ranges = [];
    state.limits = [];
    state.counts = {};
    state.selects = [];
    state.rows = [];
    state.upserted = 0;
  });

  it('o rebuild lê o catálogo inteiro em páginas, não só a primeira', async () => {
    state.registry = Array.from({ length: 1200 }, (_, i) => skill(i));
    await rebuildTemplateSkillLinks();
    // 1200 linhas em páginas de 500 = 3 requisições (0-499, 500-999, 1000-1199).
    expect(state.ranges).toEqual([
      [0, 499],
      [500, 999],
      [1000, 1499],
    ]);
  });

  it('o rebuild projeta só as colunas que o cálculo usa', async () => {
    state.registry = [skill(1)];
    await rebuildTemplateSkillLinks();
    const cols = state.selects.find((s) => s.startsWith('skill_registry:'));
    expect(cols).toBeDefined();
    expect(cols).not.toContain('*');
    expect(cols).toContain('slug');
    expect(cols).toContain('tags');
    expect(cols).toContain('department');
  });

  it('a demanda é leitura com teto sinalizado, não lista silenciosa', async () => {
    state.rows = [{ id: 's1', name: 'A', slug: 'a', tags: [], is_meta_collection: false }];
    state.counts = { skill_registry: 9000, template_skill_links: 1 };
    const r = await fetchSkillDemand();
    expect(state.limits).toContain(SKILL_DEMAND_CAP);
    expect(r.parcial).toBe(true);
    expect(r.skillsLidas).toBe(1);
  });

  it('a cobertura por departamento avisa quando o catálogo passou do teto', async () => {
    state.rows = [{ department: 'vendas' }, { department: 'vendas' }, { department: 'rh' }];
    state.counts = { skill_registry: 7000 };
    const r = await getDepartmentCoverage();
    expect(r.counts).toEqual({ vendas: 2, rh: 1 });
    expect(r.parcial).toBe(true);
  });
});
