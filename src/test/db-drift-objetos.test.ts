// O registro em `schema_migrations` não prova que o SQL rodou: o drift-check passava verde
// com cron, publicação realtime, índice e CHECK declarados e ausentes no banco.
import { describe, expect, it } from 'vitest';
// @ts-expect-error módulo .mjs de scripts/ci, sem declaração de tipos
import { compararObjetos, objetosDeclarados } from '../../scripts/ci/db-objetos-declarados.mjs';

const declarar = (...sqls: string[]) =>
  objetosDeclarados(sqls.map((sql, i) => ({ nome: `${i}.sql`, sql })));

const nomes = (conjunto: Set<string>) => [...conjunto].sort();

describe('objetosDeclarados', () => {
  it('segue a ordem das migrations: o que foi desfeito depois não é exigido', () => {
    const d = declarar(
      `SELECT cron.schedule('a', '* * * * *', 'select 1');
       SELECT cron.schedule(
         'b', '* * * * *', 'select 1');
       ALTER PUBLICATION supabase_realtime ADD TABLE public.t1, public.t2;
       CREATE TABLE public.t1 (k int, CONSTRAINT k_pos CHECK (k > 0));
       CREATE INDEX IF NOT EXISTS i1 ON public.t1 (k);
       CREATE UNIQUE INDEX i2 ON public.t2 (k);
       CREATE INDEX i_interno ON internal.x (k);
       -- CREATE INDEX i_comentado ON public.t1 (k);`,
      `SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'a';
       ALTER PUBLICATION supabase_realtime DROP TABLE public.t2;
       DROP INDEX IF EXISTS public.i2;
       ALTER TABLE public.t1 ADD CONSTRAINT k_max CHECK (k < 9);
       ALTER TABLE public.t1 DROP CONSTRAINT IF EXISTS k_pos;`,
    );
    expect(nomes(d.crons)).toEqual(['b']);
    expect(nomes(d.realtime)).toEqual(['t1']);
    expect(nomes(d.indices)).toEqual(['i1']);
    expect(nomes(d.checks)).toEqual(['t1.k_max']);
  });

  it('DROP TABLE leva junto publicação, índices e checks da tabela', () => {
    const d = declarar(
      `CREATE TABLE t (k int, CONSTRAINT k_pos CHECK (k > 0));
       CREATE INDEX i ON t (k);
       ALTER PUBLICATION supabase_realtime ADD TABLE t;`,
      `DROP TABLE IF EXISTS public.t CASCADE;`,
    );
    expect([d.realtime.size, d.indices.size, d.checks.size]).toEqual([0, 0, 0]);
  });
});

describe('compararObjetos', () => {
  const doRepo = declarar(
    `SELECT cron.schedule('a', '* * * * *', 'x');
     ALTER PUBLICATION supabase_realtime ADD TABLE public.t;
     CREATE INDEX i ON public.t (k);`,
  );
  const semDivida = { faltando: {}, cronsSemMigration: [] };

  it('reprova objeto declarado e ausente, e cron sem migration', () => {
    const r = compararObjetos({
      exigidos: doRepo,
      doRepo,
      banco: [{ k: 'crons', n: 'manual' }],
      baseline: semDivida,
    });
    expect(r.falhas).toHaveLength(4);
    expect(r.falhas.join('\n')).toContain('manual');
  });

  it('dívida conhecida não reprova e a que foi resolvida é apontada', () => {
    const r = compararObjetos({
      exigidos: doRepo,
      doRepo,
      banco: [
        { k: 'crons', n: 'a' },
        { k: 'indices', n: 'i' },
      ],
      baseline: { faltando: { realtime: ['t'], indices: ['i'] }, cronsSemMigration: [] },
    });
    expect(r.falhas).toEqual([]);
    expect(r.resolvidos).toEqual(['i']);
  });

  it('cron de migration ainda não aplicada (desta PR) não conta como falta nem como intruso', () => {
    const r = compararObjetos({
      exigidos: declarar(),
      doRepo,
      banco: [{ k: 'crons', n: 'a' }],
      baseline: semDivida,
    });
    expect(r.falhas).toEqual([]);
  });

  it('cron que a PR desagenda ainda está no banco e não é intruso', () => {
    const r = compararObjetos({
      exigidos: doRepo,
      doRepo: declarar(),
      banco: [
        { k: 'crons', n: 'a' },
        { k: 'realtime', n: 't' },
        { k: 'indices', n: 'i' },
      ],
      baseline: semDivida,
    });
    expect(r.falhas).toEqual([]);
  });
});
