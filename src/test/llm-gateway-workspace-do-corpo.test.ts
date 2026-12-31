/** llm-gateway: o `workspace_id` do corpo só vale depois de confirmada a filiação (etapa 076). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const FONTE = readFileSync(
  join(process.cwd(), 'supabase/functions/llm-gateway/index.ts'),
  'utf8',
).replace(/\/\/.*$/gm, '');

describe('llm-gateway: workspace_id do corpo', () => {
  it('confere a filiação e recusa com 403 antes de adotar o valor', () => {
    expect(FONTE).toMatch(
      /if \(workspace_id\) \{[\s\S]{0,300}?\.from\('workspace_members'\)[\s\S]{0,200}?\.eq\('user_id', user\.id\)\s*\.eq\('workspace_id', workspace_id\)[\s\S]{0,100}?if \(!claimed\?\.workspace_id\) \{\s*return refuse\([\s\S]{0,100}?'workspace_forbidden'[\s\S]{0,100}?workspaceId = claimed\.workspace_id/,
    );
  });

  it('não usa o valor do corpo como fallback nem atribuição direta', () => {
    expect(FONTE).not.toMatch(/(\|\||\?\?)\s*workspace_id\b/);
    expect(FONTE).not.toMatch(/workspaceId\s*[=:]\s*workspace_id\b/);
    expect(FONTE).not.toMatch(/body\.workspace_id\b/);
  });
});
