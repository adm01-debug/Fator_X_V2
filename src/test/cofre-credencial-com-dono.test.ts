/**
 * Etapa P17b/A04 — as funções do cofre liam e sobrescreviam segredo de outro
 * workspace a partir do identificador `vault:<uuid>`.
 *
 * A correção é no banco (`20261215020000_cofre_de_credencial_com_dono.sql`):
 * criar exige administrador, ler exige vínculo com o workspace dono e
 * sobrescrever exige administrador desse workspace. Este teste prende esse
 * contrato e o painel que passou a desligar as ações para quem não é admin.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '..');
const sql = readFileSync(
  resolve(ROOT, '../supabase/migrations/20261215020000_cofre_de_credencial_com_dono.sql'),
  'utf8',
);
const panel = readFileSync(resolve(ROOT, 'components/automation/CredentialVaultPanel.tsx'), 'utf8');

const fnBody = (name: string) => {
  const start = sql.indexOf(`FUNCTION public.${name}`);
  expect(start).toBeGreaterThan(-1);
  return sql.slice(start, sql.indexOf('$fn$;', start));
};

describe('autorização das funções do cofre', () => {
  it('criar exige administrador de workspace', () => {
    expect(fnBody('vault_create_credential')).toContain('vault_caller_manages_a_workspace()');
  });

  it('ler exige vínculo com o workspace da credencial', () => {
    const body = fnBody('vault_read_credential');
    expect(body).toContain('vault_caller_can_read(_ref)');
    expect(sql).toContain('JOIN public.workspace_members wm');
  });

  it('sobrescrever exige administrador do workspace da credencial', () => {
    expect(fnBody('vault_update_credential')).toContain('vault_caller_can_write(_ref)');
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
