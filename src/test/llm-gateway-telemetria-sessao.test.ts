/**
 * llm-gateway: a RLS de `sessions`/`session_traces` exige `workspace_id` (e o dono). Sem ele os
 * dois inserts eram recusados e nenhum trace de sessão era gravado. Também trava o aviso de
 * orçamento na resposta e o circuit breaker separado por chave própria do workspace.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const gateway = readFileSync(
  resolve(__dirname, '../../supabase/functions/llm-gateway/index.ts'),
  'utf8',
);

describe('llm-gateway — sessão, orçamento e circuit breaker', () => {
  it('grava sessão e session_trace com workspace e usuário', () => {
    const sessao = gateway.match(/from\('sessions'\)\.insert\(\{[\s\S]*?\}\)/)?.[0] ?? '';
    const trace = gateway.match(/from\('session_traces'\)\s*\.insert\(\{[\s\S]*?\}\)/)?.[0] ?? '';
    for (const insert of [sessao, trace]) {
      expect(insert).toContain('workspace_id: p.workspaceId');
      expect(insert).toContain('user_id: p.userId');
      expect(insert).toContain('agent_id: agentId');
    }
  });

  it('o aviso de orçamento entra nas respostas com e sem streaming', () => {
    expect(gateway.match(/\.\.\.budgetWarningHeader,/g)).toHaveLength(2);
    expect(gateway).toContain("'Access-Control-Expose-Headers': 'X-Budget-Warning'");
  });

  it('chave própria do workspace tem breaker separado', () => {
    expect(gateway.match(/byoWorkspaceId: workspaceId,/g)).toHaveLength(3);
    expect(gateway).toContain('`llm:${opt.provider}:${opt.byoWorkspaceId}`');
  });

  it('resposta não-ok do guardrails-engine fica registrada', () => {
    expect(gateway).toMatch(/if \(!res\.ok\) \{\s*console\.error\(/);
  });
});
