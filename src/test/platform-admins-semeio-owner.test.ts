/**
 * Etapa 077 do `docs/qa/04-PLANO.md` — `platform_admins` nasce com o dado real.
 *
 * A migration da etapa criou a tabela e trocou o guard, mas ficou vazia. Sem
 * nenhuma linha, `is_platform_admin` devolve `false` para todo mundo — inclusive
 * para o dono — e a varredura do `skill-harvester` responde 403 para todos. É
 * fail-closed correto e ainda assim um sistema que não funciona.
 *
 * O semeio não pode ser lista de UUID escrita à mão (o plano proíbe): quem é
 * `owner` de um workspace é administrador real, e é a mesma fonte que a
 * sobrecarga de 2 argumentos de `is_workspace_admin` usa.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { resolve } from 'path';

const DIR = resolve(process.cwd(), 'supabase/migrations');

function migration(...trechos: string[]): { nome: string; sql: string } {
  // O nome do arquivo tem de começar pelos trechos (evita casar com a migration
  // de semeio, que cita `platform_admins` no corpo).
  const nome = readdirSync(DIR).find((f) => f.startsWith(trechos.join('')));
  if (!nome) throw new Error(`migration não encontrada: ${trechos.join(' + ')}`);
  return { nome, sql: readFileSync(resolve(DIR, nome), 'utf-8') };
}

describe('platform_admins — semeio', () => {
  const base = migration('20261202200000');
  const semeio = migration('20261204120000');

  it('a tabela nasce sem policy, então o semeio tem de ser por migration', () => {
    expect(base.sql).toMatch(/CREATE TABLE (IF NOT EXISTS )?public\.platform_admins/);
    expect(base.sql, 'policy deu acesso de escrita a cliente — não pode').not.toMatch(
      /CREATE POLICY[\s\S]{0,400}platform_admins/i,
    );
  });

  it('o semeio insere quem é owner de workspace', () => {
    expect(semeio.sql).toMatch(/INSERT INTO public\.platform_admins/);
    expect(semeio.sql).toMatch(/w\.owner_id/);
    expect(semeio.sql).toMatch(/FROM public\.workspaces/);
  });

  it('o usuário semeado existe em auth.users', () => {
    expect(semeio.sql, 'owner órfão entraria na tabela').toMatch(
      /JOIN auth\.users\s+(AS\s+)?u\s+ON\s+u\.id\s*=\s*w\.owner_id/,
    );
  });

  it('é idempotente', () => {
    expect(semeio.sql).toMatch(/ON CONFLICT \(user_id\) DO NOTHING/);
  });

  it('não chuta UUID — o plano proíbe', () => {
    expect(semeio.sql).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  });
});
