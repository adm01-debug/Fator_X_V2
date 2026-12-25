/**
 * View `edge_function_slo` — a projecao crua que o painel `/slo` usa por baixo da
 * RPC `get_edge_slo_summary`.
 *
 * O item "View edge_function_slo + dashboard" ficou marcado como aberto em
 * docs/pendencias/_ordem.md depois que a migration entrou: nada em teste citava a
 * view, entao apagar ou renomear a coluna (o painel faz `select('function_name')`)
 * so apareceria em producao com o painel de SLO vazio. Aqui a view fica no
 * contrato do test-set, do servico e da UI ao mesmo tempo.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const ler = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

describe('view edge_function_slo', () => {
  it('o servico le a coluna que a view projeta', () => {
    const servico = ler('src/lib/slo/sloService.ts');
    expect(servico).toContain(".from('edge_function_slo')");
    expect(servico).toContain(".select('function_name')");
  });

  it('o painel consome a RPC, nao a view direto', () => {
    // O painel de SLO por edge mora em componente próprio e é renderizado por
    // SLODashboard; o contrato continua sendo "lê pela RPC, nunca direto na view".
    const painel = ler('src/components/slo/SloEdgeFunctionsPanel.tsx');
    expect(painel).toContain('fetchEdgeSloSummary(');
    expect(painel).not.toContain("from('edge_function_slo')");
    expect(ler('src/pages/SLODashboard.tsx')).toContain('SloEdgeFunctionsPanel');
  });

  it('a view nasce de migration versionada a partir de edge_invocations', () => {
    const migration = 'supabase/migrations/20261213120000_telemetria_ferramentas_e_edges.sql';
    const sql = ler(migration);
    expect(sql).toMatch(/CREATE VIEW public\.edge_function_slo/i);
    expect(sql).toMatch(/edge_invocations/);
    // security_invoker: sem isso a view roda como o dono e furaria a RLS de
    // `edge_invocations` (o mesmo cuidado das demais views do projeto).
    expect(sql).toMatch(/security_invoker\s*=\s*true/i);
    expect(sql).toMatch(/GRANT SELECT ON TABLE public\.edge_function_slo/i);
  });
});
