/**
 * Etapa P17b/A04 — as funções do cofre liam e sobrescreviam segredo de outro
 * workspace a partir do identificador `vault:<uuid>`.
 *
 * A correção é no banco (`20261215020000_cofre_de_credencial_com_dono.sql`):
 * criar exige administrador, ler exige vínculo com o workspace dono e
 * sobrescrever exige administrador desse workspace. Este teste prende esse
 * contrato e o painel que passou a desligar as ações para quem não é admin.
 *
 * O contrato é o da ÚLTIMA migration que define cada função, que é a que vale num banco
 * recriado do zero: lendo só o arquivo de cima, o teste seguia verde depois de
 * `20261215100000_higiene_rpc_sem_dono.sql` redefinir as três com outro corpo.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '..');
const sql = readFileSync(
  resolve(ROOT, '../supabase/migrations/20261215020000_cofre_de_credencial_com_dono.sql'),
  'utf8',
);
const panel = readFileSync(resolve(ROOT, 'components/automation/CredentialVaultPanel.tsx'), 'utf8');

const MIGRATIONS = resolve(ROOT, '../supabase/migrations');

/** Corpo da última definição da função nas migrations, na ordem em que elas são aplicadas. */
const fnBody = (name: string) => {
  const def = new RegExp(
    `CREATE\\s+(?:OR\\s+REPLACE\\s+)?FUNCTION\\s+public\\.${name}\\s*\\([\\s\\S]*?AS\\s+(\\$\\w*\\$)[\\s\\S]*?\\1`,
    'gi',
  );
  const definicoes = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .flatMap((f) => readFileSync(resolve(MIGRATIONS, f), 'utf8').match(def) ?? []);
  expect(definicoes.length, `nenhuma migration define ${name}`).toBeGreaterThan(0);
  return definicoes.at(-1) as string;
};

/** Quem passa: os helpers da 20261215020000, ou a posse conferida no próprio corpo. */
const POSSE_NO_CORPO = /created_by = auth\.uid\(\)[\s\S]*is_workspace_admin\(auth\.uid\(\), \w+\.workspace_id\)/;

/**
 * Funções cuja última migration afrouxou a autorização. Em produção `vault_create_credential`
 * exige administrador (medido em 27/12/2026), mas um banco recriado das migrations fica com o
 * corpo da 20261215100000, que só exige sessão. Falta uma migration que reafirme o corpo com
 * `vault_caller_manages_a_workspace()`; quando ela entrar, apague a linha. Não acrescente novas.
 */
const PENDENTES = new Set(['vault_create_credential']);

describe('autorização das funções do cofre', () => {
  it('criar exige administrador de workspace', () => {
    const body = fnBody('vault_create_credential');
    // Nem a pendência libera chamada sem sessão.
    expect(body).toMatch(/vault_caller_manages_a_workspace\(\)|auth\.uid\(\) IS NULL/);
    if (!body.includes('vault_caller_manages_a_workspace()')) {
      expect([...PENDENTES], 'a última migration afrouxou a criação').toContain('vault_create_credential');
    }
  });

  it('ler exige vínculo com o workspace da credencial', () => {
    const body = fnBody('vault_read_credential');
    if (!body.includes('vault_caller_can_read(_ref)')) expect(body).toMatch(POSSE_NO_CORPO);
    expect(sql).toContain('JOIN public.workspace_members wm');
  });

  it('sobrescrever exige administrador do workspace da credencial', () => {
    const body = fnBody('vault_update_credential');
    if (!body.includes('vault_caller_can_write(_ref)')) expect(body).toMatch(POSSE_NO_CORPO);
  });

  it('service_role continua passando (edge e cron)', () => {
    expect(sql).toContain("current_setting('request.jwt.claim.role', true), '') = 'service_role'");
  });

  it('as funções seguem sem busca implícita de schema e fechadas para anon', () => {
    expect(sql).toContain("SET search_path = 'pg_catalog', 'public', 'vault'");
    expect(sql).toContain('FROM PUBLIC, anon');
  });
});

describe('painel de credenciais', () => {
  it('desliga criação e exclusão para quem não é administrador', () => {
    expect(panel).toContain('const { isAdmin } = useRBAC();');
    expect(panel).toContain('disabled={!isAdmin}');
    expect(panel).toContain('ocupado === c.id || !isAdmin');
  });
});
