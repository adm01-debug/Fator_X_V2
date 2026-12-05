/**
 * Etapa 196 — quem bloqueia gasto é o orçamento do WORKSPACE, e só ele.
 *
 * Medição que motivou o teste: `agents` NÃO tem `monthly_budget` nem
 * `budget_alert_threshold` (information_schema), então os campos do builder não se
 * perdem só "em teoria": nunca foram gravados. Aplicar o teto por agente exigiria
 * coluna nova; o teto do workspace já é lido por `check_budget` no `llm-gateway`.
 *
 * Decisão registrada: quando o limite do mês/dia estoura com `hard_stop`, as chamadas
 * de LLM do workspace são BLOQUEADAS — não apenas alertadas.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(__dirname, '../..');
const src = (p: string) => readFileSync(resolve(root, p), 'utf8');

describe('196 — o teto bloqueia no ponto por onde toda chamada passa', () => {
  it('o llm-gateway consulta check_budget antes de chamar o provedor', () => {
    const gateway = src('supabase/functions/llm-gateway/index.ts');
    expect(gateway).toContain("rpc('check_budget'");
    expect(gateway).toMatch(/if \(!bs\.allowed\)/);
    // Sem workspace resolvido, nega — "não sei de quem é" não é "sem regra".
    expect(gateway).toContain("reason: 'workspace_required'");
  });

  it('a tela de orçamento grava no workspace_budgets, não em agents', () => {
    const page = src('src/pages/BudgetSettingsPage.tsx');
    expect(page).toContain('monthly_limit_usd');
    expect(page).toContain('hard_stop');
    expect(page).not.toContain('agents');
  });

  it('os campos de orçamento por agente se declaram rascunho do builder', () => {
    const deploy = src('src/components/agent-builder/modules/DeployModule.tsx');
    const billing = src('src/components/agent-builder/modules/BillingModule.tsx');
    for (const file of [deploy, billing]) {
      expect(file).toContain('Etapa 196');
      expect(file).toMatch(/orçamento do workspace/);
    }
    expect(billing).toContain('Não aplicado');
  });
});
