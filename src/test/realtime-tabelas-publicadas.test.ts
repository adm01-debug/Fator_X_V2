/**
 * Toda tabela que a tela assina em tempo real precisa estar na publicacao `supabase_realtime`.
 * Fora dela o canal conecta, nao da erro e nunca recebe evento: o aviso some em silencio.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { resolve, join } from 'path';

const MIGRATIONS = resolve(process.cwd(), 'supabase/migrations');

const migrations = readdirSync(MIGRATIONS)
  .filter((f) => f.endsWith('.sql'))
  .map((f) => readFileSync(join(MIGRATIONS, f), 'utf-8').replace(/^\s*--[^\n]*$/gm, ''));

/** Ja publicadas em producao (medido em pg_publication_tables em 31/12/2026). */
const JA_PUBLICADAS = [
  'document_ingestion_events',
  'document_ingestions',
  'game_day_events',
  'game_days',
];

function tabelasAssinadas(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const caminho = join(dir, e.name);
    if (e.isDirectory()) return /^tests?$/.test(e.name) ? [] : tabelasAssinadas(caminho);
    if (!/\.tsx?$/.test(e.name) || /\.test\./.test(e.name)) return [];
    return readFileSync(caminho, 'utf-8')
      .split(/['"]postgres_changes['"]/)
      .slice(1)
      .flatMap((trecho) => /table:\s*['"]([a-z0-9_]+)['"]/.exec(trecho)?.[1] ?? []);
  });
}

describe('publicacao supabase_realtime', () => {
  it('cobre toda tabela que a tela assina', () => {
    const lista = migrations
      .map((sql) => /FOREACH t IN ARRAY ARRAY\[([^\]]+)\][\s\S]+supabase_realtime/.exec(sql)?.[1])
      .find(Boolean);
    const publicadas = new Set([
      ...JA_PUBLICADAS,
      ...[...(lista ?? '').matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]),
    ]);
    const assinadas = [...new Set(tabelasAssinadas(resolve(process.cwd(), 'src')))];
    expect(assinadas.length).toBeGreaterThan(10);
    expect(assinadas.filter((t) => !publicadas.has(t))).toEqual([]);
  });
});
