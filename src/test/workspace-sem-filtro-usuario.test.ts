import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 101 do `docs/qa/04-PLANO.md` (achado RBAC-04).
 *
 * Três consultas resolviam workspace SEM nenhum filtro de usuário:
 * `monitoringService.ts:114` (listAlertRules), `:123` (createAlertRule) e
 * `knowledgeService.ts:217-221` (createKnowledgeBaseWithWorkspace). Nas duas
 * últimas o workspace arbitrário era GRAVADO como dono do registro.
 *
 * ESCOPO DO RISCO, medido em produção em 02/12: a policy de SELECT de
 * `workspace_members` é `workspace_id IN get_user_workspace_ids(auth.uid())`, então
 * a RLS já restringia o resultado aos workspaces do próprio usuário. O impacto real
 * era "workspace errado entre os seus", não cruzamento de inquilino — e é por isso
 * que a etapa estava marcada `[~]`. O defeito de código, esse sim, era real: a
 * escolha era arbitrária e não vinha do usuário logado.
 */
function lerFonte(caminho: string): string {
  return readFileSync(resolve(process.cwd(), caminho), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/\s+/g, ' ')
    .replace(/"/g, "'");
}

const SERVICOS = ['src/services/monitoringService.ts', 'src/services/knowledgeService.ts'];

describe('serviços — ninguém mais resolve workspace por conta própria', () => {
  for (const caminho of SERVICOS) {
    it(`${caminho} não consulta workspace_members direto`, () => {
      const src = lerFonte(caminho);
      expect(src, `${caminho} voltou a resolver workspace sem passar pelo resolvedor`).not.toMatch(
        /from\( ?'workspace_members' ?\)/,
      );
      expect(src).toMatch(/resolveWorkspaceIdAtual\(\)/);
    });
  }

  it('o resolvedor usado é o canônico, do arquivo que 17 outros consomem', () => {
    for (const caminho of SERVICOS) {
      expect(lerFonte(caminho)).toMatch(
        /import \{ resolveWorkspaceIdAtual \} from '@\/hooks\/useCurrentWorkspace'/,
      );
    }
  });

  it('sem workspace, a escrita falha em vez de gravar nulo', () => {
    // Antes: `workspace_id: member?.workspace_id` gravava `undefined`/null quando a
    // consulta não achava linha — registro órfão, sem dono.
    const mon = lerFonte('src/services/monitoringService.ts');
    const kno = lerFonte('src/services/knowledgeService.ts');
    expect(mon, 'createAlertRule voltou a gravar sem workspace').toMatch(
      /if \(!workspaceId\) throw new Error\('Workspace não identificado'\)/,
    );
    expect(kno, 'createKnowledgeBase voltou a gravar sem workspace').toMatch(
      /if \(!workspaceId\) throw new Error\('Workspace não identificado'\)/,
    );
    expect(mon, 'o insert voltou a usar o workspace da consulta solta').not.toMatch(
      /workspace_id: member\?\.workspace_id/,
    );
    expect(kno, 'o insert voltou a usar o workspace da consulta solta').not.toMatch(
      /workspace_id: member\?\.workspace_id/,
    );
  });

  it('a leitura sem workspace devolve lista vazia, não lista de outro workspace', () => {
    const mon = lerFonte('src/services/monitoringService.ts');
    expect(mon).toMatch(
      /const workspaceId = await resolveWorkspaceIdAtual\(\); if \(!workspaceId\) return \{ data: \[\] as Array<Record<string, unknown>>, total: 0 \}/,
    );
  });

  it('o resolvedor do usuário logado existe e usa o client de auth', () => {
    const hook = lerFonte('src/hooks/useCurrentWorkspace.ts');
    expect(hook).toMatch(/export async function resolveWorkspaceIdAtual/);
    // ADR 006: auth vem do client de auth; `from()`/RPC vêm do externalClient.
    expect(hook).toMatch(/supabase\.auth\.getUser\(\)/);
    // E ele delega para a resolução determinística, não reimplementa a consulta.
    expect(hook).toMatch(/return resolveWorkspaceId\(user\.id\)/);
  });
});
