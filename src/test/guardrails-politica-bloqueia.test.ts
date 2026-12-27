/**
 * Etapa 177 — guardrails entram no caminho de execução, não são console de teste.
 *
 * Medição que motivou o teste: `GuardrailsPolicyEditor` e `GuardrailsLibrary` gravam em
 * `guardrail_policies`, mas `llm-gateway.checkGuardrails` só lia `agents.config.guardrails`.
 * Uma política salva na tela não bloqueava nada. Agora o gateway consulta
 * `guardrails-engine` (que já é workspace-scoped) antes de chamar o provedor.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(__dirname, '../..');
const gateway = readFileSync(resolve(root, 'supabase/functions/llm-gateway/index.ts'), 'utf8');
const engine = readFileSync(resolve(root, 'supabase/functions/guardrails-engine/index.ts'), 'utf8');

describe('177 — política de guardrail bloqueia a chamada', () => {
  it('o gateway consulta o engine com o agente da chamada', () => {
    expect(gateway).toContain('checkWorkspaceGuardrailPolicies');
    expect(gateway).toContain('/functions/v1/guardrails-engine');
    expect(gateway).toMatch(/action: 'check_input', text: userMessage, agent_id: agentId/);
  });

  it('bloqueio do engine derruba a requisição (403), como o de agents.config', () => {
    expect(gateway).toMatch(/if \(policy\.blocked\) \{\s*gr\.passed = false;/);
    expect(gateway).toContain("error: 'Blocked by guardrails'");
    expect(gateway).toContain('status: 403');
  });

  it('sem política salva, nada muda (used_defaults não bloqueia)', () => {
    expect(gateway).toContain('if (body.used_defaults || body.action !==');
  });

  it('engine fora do ar não inventa bloqueio', () => {
    // O comportamento é provado em `lote2-e4-gateway.test.ts`.
    expect(gateway).toMatch(/const semPolitica = \{ blocked: false, triggered: \[\]/);
    expect(gateway).toMatch(/catch \(err\) \{[\s\S]{0,200}return semPolitica;/);
  });

  it('o engine lê a política do workspace e mantém o padrão do rail ausente', () => {
    expect(engine).toContain('guardrail_policies');
    expect(engine).toContain('DEFAULT_RULES');
    expect(engine).toMatch(/is_enabled === false\) return DEFAULT_RULES/);
  });

  it('a consulta ao engine fica antes do orçamento e da chamada ao provedor', () => {
    const guardrailAt = gateway.indexOf('checkWorkspaceGuardrailPolicies(agent_id, userMessage)');
    const budgetAt = gateway.indexOf("rpc('check_budget'");
    expect(guardrailAt).toBeGreaterThan(0);
    expect(guardrailAt).toBeLessThan(
      budgetAt === -1
        ? Number.MAX_SAFE_INTEGER
        : gateway.indexOf('const budget = await checkBudget'),
    );
  });
});
