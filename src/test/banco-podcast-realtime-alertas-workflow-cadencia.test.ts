/**
 * Guardas das migrations 20261228500200..500500 (L05-008, L11-020, L08-108,
 * L09-022). O comportamento em si (RLS, CHECK) roda no replay em
 * PostgreSQL; aqui se trava o que o repositorio precisa continuar declarando.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { resolve, join } from 'path';

const ROOT = process.cwd();
const MIGRATIONS = resolve(ROOT, 'supabase/migrations');

const sqlSemComentario = readdirSync(MIGRATIONS)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(MIGRATIONS, f), 'utf-8').replace(/^\s*--[^\n]*$/gm, ''));
const tudo = sqlSemComentario.join('\n');

/** Publicadas em producao antes destas migrations (medido em pg_publication_tables). */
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

describe('L05-008: audio do podcast no storage', () => {
  it('o bucket aceita audio/mpeg e ha leitura e exclusao para a pasta podcasts', () => {
    expect(tudo).toMatch(/array_append\(allowed_mime_types, 'audio\/mpeg'\)/);
    expect(tudo).toMatch(/CREATE POLICY "Members read workspace podcasts"[^;]+FOR SELECT/);
    expect(tudo).toMatch(
      /CREATE POLICY "Author or admin delete workspace podcasts"[^;]+FOR DELETE/,
    );
  });
});

describe('L11-020: publicacao supabase_realtime', () => {
  it('cobre toda tabela que a tela assina', () => {
    const lista = sqlSemComentario
      .map((sql) => /FOREACH t IN ARRAY ARRAY\[([^\]]+)\][\s\S]+supabase_realtime/.exec(sql)?.[1])
      .find(Boolean);
    const publicadas = new Set([
      ...JA_PUBLICADAS,
      ...[...(lista ?? '').matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]),
    ]);
    const assinadas = [...new Set(tabelasAssinadas(resolve(ROOT, 'src')))];
    expect(assinadas.length).toBeGreaterThan(10);
    expect(assinadas.filter((t) => !publicadas.has(t))).toEqual([]);
  });

  it('policy TO public de tabela publicada passa a valer so para authenticated', () => {
    const sql = sqlSemComentario.find((s) => /ADD TABLE public\.%I/.test(s));
    expect(sql).toMatch(/p\.roles = '\{public\}'[\s\S]+get_user_workspace_ids/);
    expect(sql).toMatch(/ALTER POLICY %I ON public\.%I TO authenticated/);
  });
});

describe('L08-108: alertas globais', () => {
  it('admin da plataforma le e atualiza security_alerts sem workspace', () => {
    for (const cmd of ['SELECT', 'UPDATE']) {
      expect(tudo).toMatch(
        new RegExp(
          `ON public\\.security_alerts\\s+FOR ${cmd} TO authenticated\\s+USING \\(workspace_id IS NULL AND \\(SELECT public\\.is_platform_admin`,
        ),
      );
    }
  });
});

describe('L09-022: CHECK de workflow_runs.status', () => {
  it('a ultima definicao aceita awaiting_approval e mantem os status anteriores', () => {
    const ultima = [...tudo.matchAll(/ADD CONSTRAINT workflow_runs_status_check[^;]+;/g)].at(
      -1,
    )?.[0];
    for (const status of [
      'running',
      'completed',
      'failed',
      'cancelled',
      'timeout',
      'rejected',
      'awaiting_approval',
    ]) {
      expect(ultima).toContain(`'${status}'`);
    }
  });
});
