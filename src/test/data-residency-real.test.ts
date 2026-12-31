/**
 * Guard: DataResidencyPage nao pode voltar a exibir tenant, volume ou latencia inventados.
 *
 * Estado anterior: TENANTS era fixture (ws_001 com 142 GB, ws_002 com 47 GB) e cada regiao
 * tinha uma latencia fixa no codigo ("12ms", "120ms"). O clique em regiao so dava toast.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ler = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const pagina = ler('src/pages/DataResidencyPage.tsx');

describe('residencia de dados usa dado real', () => {
  it('persiste pelo servico', () => {
    expect(pagina).toContain("from \"@/services/dataResidencyService\"");
    expect(pagina).toContain('getResidencia');
    expect(pagina).toContain('salvarResidencia');
    expect(pagina).toContain('listarTenants');
  });

  it('nao tem tenant ficticio nem volume inventado', () => {
    expect(pagina).not.toContain('ws_001');
    expect(pagina).not.toContain('Cliente Premium A');
    expect(pagina).not.toContain('dataGB');
    expect(pagina).not.toContain('142');
  });

  it('nao tem latencia fixa por regiao', () => {
    expect(pagina).not.toContain('12ms');
    expect(pagina).not.toContain('120ms');
    expect(pagina).not.toContain('320ms');
  });

  it('o servico nao afirma migracao aplicada sem confirmacao', () => {
    const servico = ler('src/services/dataResidencyService.ts');
    expect(servico).toContain('applied');
    // a config padrao nasce sem migracao aplicada
    expect(servico).toMatch(/applied:\s*false/);
  });

  it('a tabela nasce com RLS, policy e grant', () => {
    const sql = ler('supabase/migrations/20261229091000_workspace_data_residency.sql');
    expect(sql).toContain('ALTER TABLE public.workspace_data_residency ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('is_workspace_admin');
    expect(sql).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_data_residency');
    expect(sql).toContain('CHECK (primary_region IN');
  });
});