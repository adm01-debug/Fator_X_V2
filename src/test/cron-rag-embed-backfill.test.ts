/**
 * Etapa 171 do `docs/qa/04-PLANO.md` — o `rag-embed-backfill` precisa de um
 * agendamento de verdade, com credencial conferida no banco.
 *
 * Antes desta etapa o cabecalho da edge prometia "cron a cada 5 min" e nenhuma
 * migration criava o job (medido em `cron.job`: 27 jobs, nenhum de backfill).
 * Os dois defeitos que este guard trava:
 *  1. a migration que agenda o job desaparecer (volta a nao existir recuperacao);
 *  2. o job ser criado com a credencial quebrada — `current_setting(
 *     'app.settings.service_role_key')` nao esta definido em nenhuma migration
 *     (achado CRON-01), o header sairia `Bearer ` vazio e o job falharia em
 *     silencio quando o JWT fosse religado.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { resolve } from 'path';

const MIGRATIONS = resolve(process.cwd(), 'supabase/migrations');
const EDGE = readFileSync(
  resolve(process.cwd(), 'supabase/functions/rag-embed-backfill/index.ts'),
  'utf-8',
);

function migrationsComAgendamento(): { arquivo: string; sql: string }[] {
  return readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .map((arquivo) => ({ arquivo, sql: readFileSync(resolve(MIGRATIONS, arquivo), 'utf-8') }))
    .filter((m) => /cron\.schedule\(\s*'rag-embed-backfill'/.test(m.sql));
}

describe('rag-embed-backfill — agendamento declarado em migration', () => {
  it('existe exatamente uma migration que agenda o job', () => {
    const encontradas = migrationsComAgendamento();
    expect(encontradas.map((m) => m.arquivo)).toHaveLength(1);
  });

  it('o job usa x-cron-secret lido de internal.cron_tokens, nao GUC inexistente', () => {
    // So o comando agendado: o cabecalho da migration cita a GUC para explicar
    // por que ela nao e usada.
    const { sql: completa } = migrationsComAgendamento()[0];
    const sql = completa.replace(/^\s*--[^\n]*$/gm, '');
    expect(sql).toContain("'x-cron-secret'");
    expect(sql).toContain("internal.cron_tokens WHERE name = 'rag-embed-backfill'");
    expect(sql, 'GUC app.settings.service_role_key nunca foi definido em migration').not.toContain(
      'app.settings.service_role_key',
    );
  });

  it('o token do job nasce no banco', () => {
    const { sql } = migrationsComAgendamento()[0];
    expect(sql).toMatch(/INSERT INTO internal\.cron_tokens[\s\S]*'rag-embed-backfill'/);
  });

  it('a edge aceita o chamador do job e nega quem nao apresenta credencial', () => {
    expect(EDGE).toContain("jobName: 'rag-embed-backfill'");
    expect(EDGE).toMatch(/caller\.kind === 'denied'[\s\S]{0,40}return caller\.error/);
  });

  it('o comentario do periodo diz o que a migration agenda', () => {
    // O período sai do cron agendado; o comentário tem de dizer o mesmo número.
    const { sql } = migrationsComAgendamento()[0];
    const cron = sql.match(/cron\.schedule\(\s*'rag-embed-backfill',\s*'([^']+)'/)?.[1];
    const minutos = cron?.match(/^\*\/(\d+) \* \* \* \*$/)?.[1];
    expect(minutos, `cron fora do formato "a cada N min": ${cron}`).toBeDefined();
    expect(EDGE).toContain(`cron a cada ${minutos} min`);
    expect(EDGE).toMatch(/cron a cada 15 min/);
    expect(EDGE).not.toMatch(/cron a cada 5 min/);
  });
});
