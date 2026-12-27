import type { PermissionKey } from '@/services/rbacService';

/** Rota que exige permissão específica. Fora do mapa, o link é livre. */
export const PERMISSAO_POR_ROTA: Record<string, PermissionKey | PermissionKey[]> = {
  '/agents': 'agents.read',
  '/agents/workflows': 'agents.read',
  '/agents/installed-skills': 'agents.read',
  '/agent-sessions': 'agents.read',
  '/workflows': 'workflows.read',
  '/orchestration': 'workflows.read',
  '/automation': 'workflows.read',
  '/graph-executions': 'workflows.read',
  '/knowledge': 'knowledge.read',
  '/knowledge-management': 'knowledge.read',
  '/knowledge-graph': 'knowledge.read',
  '/knowledge-decay': 'knowledge.read',
  '/skills/library': 'knowledge.read',
  '/skills': 'knowledge.read',
  '/skills/harvest': 'knowledge.read',
  '/memory': 'knowledge.read',
  '/oracle': 'oracle.query',
  '/datahub': 'datahub.read',
  '/data-storage': 'datahub.read',
  '/team': 'team.read',
  '/rbac/roles': 'team.roles',
  '/rbac/permissions': 'team.roles',
  '/settings': 'settings.read',
  '/settings/budget': 'settings.billing',
  '/billing': 'settings.billing',
  '/creator-payouts': 'payouts.manage',
  '/monitoring': 'monitoring.read',
  '/monitoring/metrics': 'monitoring.read',
  '/traces': 'monitoring.traces',
  '/observability': 'monitoring.read',
  '/observability/slo': 'monitoring.read',
  '/admin': 'monitoring.audit',
  '/audit': 'monitoring.audit',
  '/system-jobs': 'monitoring.audit',
  '/webhook-events': 'monitoring.audit',
  // `/tools`, `/mcp-servers` e `/integrations` ficam fora: `tools.read` e `integrations.read`
  // não existem na tabela `permissions`, e exigir delas escondia o link de todo não admin.
  '/security': 'security.read',
  '/security/sbom': 'security.read',
  '/security/vulnerabilities': 'security.read',
  '/security/secrets-rotation': 'security.write',
  '/security/pentests': 'security.read',
  '/security/pentest-findings': 'security.read',
  '/security/risks': 'security.read',
  '/security/vendors': 'security.read',
  '/security/bcp': 'security.read',
  '/security/changes': 'security.write',
  '/security/ir': 'security.read',
  '/security/assets': 'security.read',
  '/security/ip-whitelist': 'security.write',
  '/security/forensic-snapshots': 'security.read',
  '/security/chaos-experiments': 'security.write',
  '/security/bcp-tests': 'security.read',
  '/compliance-reports': 'compliance.read',
  '/compliance-frameworks': 'compliance.read',
  '/lgpd': 'compliance.read',
  '/lgpd-governanca': 'compliance.manage',
  '/governance': 'governance.write',
  '/governance/freeze-windows': 'governance.write',
  '/approvals': 'governance.write',
  '/code-interpreter': 'code.execute',
};

/** O usuário enxerga o link? Sem permissão exigida, sempre. */
export function podeVerRota(
  url: string,
  can: (p: PermissionKey | PermissionKey[]) => boolean,
): boolean {
  const exigida = PERMISSAO_POR_ROTA[url];
  if (!exigida) return true;
  return can(exigida);
}

/**
 * Enquanto as permissões não chegaram (ou se a consulta falhou), mostra o menu
 * inteiro: rota protegida já tem próprio guarda, e esconder tudo por falta de
 * dado seria pior do que mostrar um link a mais.
 */
export function filtrarMenuVisivel<T extends { key: string; items: Array<{ url: string }> }>(
  secoes: T[],
  permissoes: {
    loading: boolean;
    erro: boolean;
    can: (p: PermissionKey | PermissionKey[]) => boolean;
  },
): T[] {
  if (permissoes.loading || permissoes.erro) return secoes;
  return secoes
    .map((secao) => ({
      ...secao,
      items: secao.items.filter((i) => podeVerRota(i.url, permissoes.can)),
    }))
    .filter((secao) => secao.items.length > 0);
}
