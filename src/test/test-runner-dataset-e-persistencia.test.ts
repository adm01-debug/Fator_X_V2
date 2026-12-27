import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const RAIZ = join(__dirname, '..', '..');
const EDGE = join(RAIZ, 'supabase', 'functions', 'test-runner', 'index.ts');
const DIALOGO = join(RAIZ, 'src', 'components', 'dialogs', 'CreateEvaluationDialog.tsx');
const MIGRATIONS = join(RAIZ, 'supabase', 'migrations');

const edge = readFileSync(EDGE, 'utf8');
const dialogo = readFileSync(DIALOGO, 'utf8');

function migration(prefixo: string): string {
  const arquivo = readdirSync(MIGRATIONS).find((f) => f.startsWith(prefixo));
  if (!arquivo) throw new Error(`migration ${prefixo} não encontrada`);
  return readFileSync(join(MIGRATIONS, arquivo), 'utf8');
}

describe('etapas 178-181 — avaliação com dataset executa e é persistida', () => {
  it('178: o schema aceita dataset_id e evaluation_run_id', () => {
    expect(edge).toContain('dataset_id: z.string().uuid().optional()');
    expect(edge).toContain('evaluation_run_id: z.string().uuid().optional()');
  });

  it('178: test_cases deixou de ser obrigatório, mas o refine exige um dos dois', () => {
    expect(edge).toMatch(/\.max\(50\)\s*\n?\s*\.optional\(\),/);
    expect(edge).not.toContain('})).min(1).max(50),');
    expect(edge).toContain('.refine((d) => (d.test_cases?.length ?? 0) > 0 || !!d.dataset_id');
  });

  it('178: dataset é lido de test_cases com o client do chamador, e o teto de 50 vale', () => {
    expect(edge).toContain(".from('test_cases')");
    expect(edge).toContain(".eq('dataset_id', parsed.data.dataset_id)");
    expect(edge).toContain('cases.slice(0, 50)');
    expect(edge).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
  });

  it('179: grava evaluation_runs só quando há run, com pass_rate em fração', () => {
    const bloco = edge.slice(edge.indexOf('if (evaluation_run_id)'));
    expect(bloco).toContain(".from('evaluation_runs')");
    expect(bloco).toContain("status: 'completed'");
    expect(bloco).toContain('pass_rate: passRate');
    expect(bloco).toContain('completed_at');
    expect(bloco).not.toContain('judge_scores');
    expect(edge).toContain('const passRate = results.length > 0 ? passed / results.length : 0;');
  });

  it('180: o run nasce em fila e só vira running quando há dataset', () => {
    expect(dialogo).toContain("status: 'queued'");
    expect(dialogo).not.toContain("status: 'running',\n      });");
    expect(dialogo).toContain("await updateEvaluationRun(evalRun.id, { status: 'running' });");
    expect(dialogo).not.toContain('execute manualmente');
  });

  it('181: o CHECK do status existe e cobre os quatro valores do front', () => {
    const sql = migration('20261204131000').replace(/--[^\n]*/g, '');
    // Só o que está dentro do CHECK: os comentários da migration também citam 'queued' e 'running'.
    const check = sql.match(
      /ADD CONSTRAINT chk_evaluation_runs_status\s+CHECK \(status IS NULL OR status IN \(([^)]*)\)\)/,
    )?.[1];
    expect(check, 'CHECK do status não encontrado').toBeDefined();
    const valores = [...check!.matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
    expect(valores.sort()).toEqual(['completed', 'failed', 'queued', 'running']);
    // Nenhuma migration posterior pode trocar o vocabulário sem passar por aqui.
    const definem = readdirSync(MIGRATIONS).filter(
      (f) =>
        f.endsWith('.sql') &&
        /ADD CONSTRAINT chk_evaluation_runs_status/.test(
          readFileSync(join(MIGRATIONS, f), 'utf8').replace(/--[^\n]*/g, ''),
        ),
    );
    expect(definem).toHaveLength(1);
    expect(sql).toContain('chk_evaluation_runs_status');
    expect(sql).toContain('NOT VALID');
  });
});
