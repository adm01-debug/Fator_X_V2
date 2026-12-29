/**
 * No Supabase gerenciado não existe `app.settings.*`: a função do job
 * `eventos-despachante` tem de ler o segredo e a URL do Vault.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = resolve(__dirname, '../../supabase/migrations');
const DEFINICAO = /CREATE OR REPLACE FUNCTION public\.eventos_despachar_cron\(\)[\s\S]*?\$fn\$;/i;

/** Corpo da definição que vale: a da última migration que cria a função. */
const vigente = readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(resolve(dir, f), 'utf8').match(DEFINICAO)?.[0])
  .filter(Boolean)
  .at(-1);

describe('eventos_despachar_cron', () => {
  it('lê o segredo do Vault, e não de app.settings', () => {
    expect(vigente).toBeDefined();
    expect(vigente).not.toContain('app.settings');
    expect(vigente).toContain("ds.name = 'eventos_cron_secret'");
  });

  it('sai sem chamar a edge quando o segredo não está no cofre', () => {
    expect(vigente).toMatch(/IF v_secret IS NULL THEN\s+RETURN;[\s\S]*net\.http_post/);
  });
});
