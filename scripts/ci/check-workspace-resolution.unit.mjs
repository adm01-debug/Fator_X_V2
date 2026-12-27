import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linhasProibidas, ehArquivoDeTeste, ehPermitido, MARCADOR } from './check-workspace-resolution.mjs';

const CONSULTA = `const { data } = await supabaseExternal\n  .from('workspace_members')\n  .select('workspace_id')\n  .eq('user_id', id)\n  .limit(1)\n  .maybeSingle();`;

test('consulta sem marcador e violacao', () => {
  assert.deepEqual(linhasProibidas(CONSULTA), [2]);
});

test('marcador nas 3 linhas acima libera', () => {
  const src = `// ${MARCADOR} — lista todos os workspaces\n${CONSULTA}`;
  assert.deepEqual(linhasProibidas(src), []);
});

test('marcador longe demais nao libera', () => {
  const src = `// ${MARCADOR}\n\n\n\n\n${CONSULTA}`;
  assert.deepEqual(linhasProibidas(src), [7]);
});

test('aspas duplas, crase e chamada quebrada em varias linhas tambem contam', () => {
  for (const alvo of ['"workspace_members"', '`workspace_members`', "\n    'workspace_members',\n  "]) {
    const src = CONSULTA.replace("'workspace_members'", alvo);
    assert.deepEqual(linhasProibidas(src), [2], alvo);
    assert.deepEqual(linhasProibidas(`// ${MARCADOR}\n${src}`), [], alvo);
  }
  assert.deepEqual(linhasProibidas("db.from('workspace_members_safe')"), []);
});

test('consulta que nao e de workspace_members nao conta', () => {
  assert.deepEqual(linhasProibidas("supabaseExternal.from('workspaces').select('id');"), []);
});

test('o dono da decisao e o teamsService estao na allowlist', () => {
  assert.equal(ehPermitido('src/hooks/useCurrentWorkspace.ts'), true);
  assert.equal(ehPermitido('src/services/teamsService.ts'), true);
  assert.equal(ehPermitido('src/lib/agentService.ts'), false);
});

test('arquivos de teste sao ignorados', () => {
  assert.equal(ehArquivoDeTeste('src/lib/x.test.ts'), true);
  assert.equal(ehArquivoDeTeste('src/lib/__tests__/x.ts'), true);
  assert.equal(ehArquivoDeTeste('src/test/x.ts'), true);
  assert.equal(ehArquivoDeTeste('src/lib/x.ts'), false);
});
