/**
 * Guard: EnterpriseSSOPage precisa persistir de verdade.
 *
 * Estado anterior: todo o formulario (provedor, metadata, entityId, dominios, forcar SSO)
 * vivia em useState e o botao Salvar so mostrava
 *   "Configuracao SAML nao foi salva: persistencia de SSO ainda nao implementada".
 * Os dominios 'fatorx.app' e 'cliente-exemplo.com.br' eram fixture na tela.
 *
 * Este teste falha se alguem voltar a guardar estado local sem persistencia.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const raiz = process.cwd();
const ler = (p: string) => readFileSync(join(raiz, p), 'utf8');

describe('SSO empresarial persiste no banco', () => {
  const pagina = ler('src/pages/EnterpriseSSOPage.tsx');

  it('a tela usa o servico de SSO, nao estado solto', () => {
    expect(pagina).toContain("from '@/services/ssoService'");
    expect(pagina).toContain('getSsoConfig');
    expect(pagina).toContain('salvarSsoConfig');
    expect(pagina).toContain('adicionarSsoDominio');
    expect(pagina).toContain('removerSsoDominio');
  });

  it('nao anuncia mais que a persistencia nao existe', () => {
    expect(pagina).not.toContain('persistencia de SSO ainda nao implementada');
  });

  it('nao carrega dominio de exemplo fixo', () => {
    expect(pagina).not.toContain('cliente-exemplo.com.br');
    expect(pagina).not.toContain("'fatorx.app'");
  });

  it('os provedores oferecidos existem no CHECK da migration', () => {
    const sql = ler('supabase/migrations/20261229090000_workspace_sso_persistente.sql');
    const permitidos = (sql.match(/provider IN \(([^)]+)\)/)?.[1] ?? '')
      .split(',')
      .map((s) => s.trim().replace(/'/g, ''))
      .filter(Boolean);
    expect(permitidos.length).toBeGreaterThan(0);
    const oferecidos = [...pagina.matchAll(/key: '([a-z-]+)', name:/g)].map((m) => m[1]);
    expect(oferecidos.length).toBeGreaterThan(0);
    for (const key of oferecidos) {
      expect(permitidos).toContain(key);
    }
  });

  it('as tabelas nascem com RLS, policy e grant', () => {
    const sql = ler('supabase/migrations/20261229090000_workspace_sso_persistente.sql');
    for (const tabela of ['workspace_sso_config', 'workspace_sso_domains']) {
      expect(sql).toContain(`ALTER TABLE public.${tabela} ENABLE ROW LEVEL SECURITY`);
      expect(sql).toContain(`ON public.${tabela}`);
    }
    expect(sql).toContain('is_workspace_admin');
    expect(sql).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_sso_config');
    expect(sql).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_sso_domains');
  });
});