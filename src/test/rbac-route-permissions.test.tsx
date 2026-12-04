/**
 * Etapa 119 do `docs/qa/04-PLANO.md` (RBAC-01, RBAC-02) -- o mapa rota -> permissao,
 * congelado.
 *
 * `src/App.tsx` tem 153 rotas e o guard foi copiado de rota em rota; nada no
 * repositorio registrava qual permissao cada tela DEVERIA exigir. Sem esse registro,
 * qualquer ajuste de RBAC e uma mudanca sem referencia: ninguem consegue revisar se o
 * novo mapa esta certo, nem detectar que a proxima rota nasceu sem guarda.
 *
 * O mapa abaixo foi escrito a mao e reflete o estado atual -- esta etapa NAO muda
 * comportamento. A partir daqui toda mudanca de RBAC e um diff neste arquivo,
 * revisavel linha a linha.
 *
 * Nao gere o mapa a partir do `App.tsx`: o teste passaria sempre e nao verificaria
 * nada (o mesmo defeito que a etapa 092 fechou).
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const APP = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');

/** Rota -> permissao exigida. Escrito a mao: cada linha e uma decisao. */
const MAPA_ESPERADO: Record<string, string> = {
  '/admin': 'team.roles',
  '/approvals': 'agents.deploy',
  '/billing': 'settings.billing',
  '/browser-agent': 'workflows.execute',
  '/budgets': 'settings.billing',
  '/canary': 'agents.deploy',
  '/code-interpreter': 'workflows.execute',
  '/compliance-frameworks': 'settings.write',
  '/compliance-reports': 'settings.write',
  '/computer-use': 'workflows.execute',
  '/creator-payouts': 'settings.billing',
  '/deployments': 'agents.deploy',
  '/governance': 'team.roles',
  '/governance/freeze-windows': 'settings.write',
  '/lgpd': 'monitoring.audit',
  '/lgpd-governanca': 'settings.write',
  '/observability/chaos': 'settings.write',
  '/observability/dr-drills': 'settings.write',
  '/rbac/permissions': 'team.roles',
  '/rbac/roles': 'team.roles',
  '/rbac/roles/:roleKey': 'team.roles',
  '/residency': 'settings.write',
  '/security': 'settings.api_keys',
  '/security/assets': 'settings.write',
  '/security/bcp': 'settings.write',
  '/security/bcp-tests': 'monitoring.audit',
  '/security/changes': 'settings.write',
  '/security/forensic-snapshots': 'monitoring.audit',
  '/security/ip-whitelist': 'settings.write',
  '/security/ir': 'settings.write',
  '/security/pentest-findings': 'settings.write',
  '/security/pentests': 'settings.write',
  '/security/performance': 'settings.write',
  '/security/risks': 'settings.write',
  '/security/sbom': 'settings.write',
  '/security/secrets-rotation': 'settings.api_keys',
  '/security/vendors': 'settings.write',
  '/security/vulnerabilities': 'settings.write',
  '/settings': 'settings.read',
  '/settings/budget': 'settings.billing',
  '/settings/slack': 'settings.read',
  '/skills/harvest': 'team.roles',
  '/sso': 'settings.write',
  '/team': 'team.read',
};

/**
 * Rotas que conscientemente NAO tem guarda. Rota nova sem guarda e sem estar aqui
 * reprova o teste -- e o unico jeito de o 154o item nao nascer esquecido.
 */
const SEM_GUARDA_CONSCIENTE = new Set<string>([
  '*',
  '/',
  '/a2a',
  '/ab-test',
  '/agent-builder',
  '/agent-evals',
  '/agent-experiments',
  '/agent-sessions',
  '/agents',
  '/agents/:id',
  '/agents/:id/alerts',
  '/agents/:id/traces',
  '/agents/:id/versions',
  '/agents/:id/versions/v/:versionId',
  '/agents/installed-skills',
  '/agents/new',
  '/agents/swarm',
  '/agents/templates',
  '/agents/workflows',
  '/ai-studio',
  '/arena',
  '/auth',
  '/automation',
  '/automations',
  '/brain',
  '/builder',
  '/builder/:id',
  '/chat',
  '/chat/:agentId',
  '/cost-optimizer',
  '/cost-simulator',
  '/crm',
  '/dashboard',
  '/data-storage',
  '/datahub',
  '/debugger',
  '/deploy/openclaw',
  '/disaster-recovery',
  '/docs/partitioning',
  '/docs/typography',
  '/email-triggers',
  '/entity-resolution',
  '/evaluations',
  '/federated-learning',
  '/fine-tuning',
  '/graph-executions',
  '/help/:slug',
  '/help/:slug/:articleSlug',
  '/help/:slug/forum',
  '/help/:slug/forum/:threadId',
  '/knowledge',
  '/knowledge-decay',
  '/knowledge-graph',
  '/knowledge-management',
  '/knowledge-management/article/:id',
  '/llm-cost-by-caller',
  '/marketplace-pro',
  '/mcp-servers',
  '/memory',
  '/mobile-sdk',
  '/monitoring',
  '/monitoring/metrics',
  '/multi-tenancy',
  '/nlp',
  '/observability',
  '/observability/cost-anomalies',
  '/observability/game-days',
  '/observability/game-days/:id/live',
  '/observability/oncall',
  '/observability/playbooks',
  '/observability/postmortems',
  '/observability/postmortems/:id',
  '/observability/slo',
  '/observability/synthetic',
  '/openclaw',
  '/openclaw/templates',
  '/oracle',
  '/orchestration',
  '/prompts',
  '/prompts/:id',
  '/prompts/experiments',
  '/replay',
  '/reset-password',
  '/routing',
  '/schema-dictionary',
  '/search',
  '/security/chaos-experiments',
  '/share/n',
  '/simulation',
  '/skills',
  '/skills/audit',
  '/skills/composer',
  '/skills/library',
  '/smolagent',
  '/super-cerebro',
  '/super-cerebro/e2ee-simulacao',
  '/super-cerebro/n/:notebookId/note/:noteId',
  '/synthetic-data',
  '/system-jobs',
  '/tools',
  '/traces',
  '/vendas',
  '/vision',
  '/voice',
  '/voice-agents',
  '/voice-telephony',
  '/webhook-events',
  '/widget-builder',
  '/workflows',
]);

interface RotaLida {
  path: string;
  permission: string | null;
}

/**
 * Le `(path, permission)` de cada `<Route>`. O guard fica DENTRO do `SafePage`
 * (`<SafePage><ProtectedRoute permission=...>`), entao o bloco da rota vai do
 * `path=` ate o proximo `<Route`, nunca uma janela fixa de linhas.
 */
export function lerRotas(app: string): RotaLida[] {
  const linhas = app.split(/\r?\n/u);
  const rotas: RotaLida[] = [];
  linhas.forEach((linha, i) => {
    const m = /path="([^"]+)"/u.exec(linha);
    if (!m) return;
    // So conta como rota quando o `path=` pertence a um `<Route>` (abre nesta linha
    // ou nas duas anteriores, para o caso de o atributo descer de linha).
    const abertura = linhas
      .slice(Math.max(0, i - 2), i + 1)
      .join('\n');
    if (!abertura.includes('<Route')) return;

    let bloco = '';
    for (let j = i; j < linhas.length && j < i + 40; j += 1) {
      if (j > i && linhas[j].includes('<Route')) break;
      bloco += `${linhas[j]}\n`;
    }
    const perm = /permission="([^"]+)"/u.exec(bloco);
    rotas.push({ path: m[1], permission: perm ? perm[1] : null });
  });
  return rotas;
}

/** Permissoes declaradas no seed de `permissions` (migrations/20260416180547_*). */
function permissoesDoSeed(): Set<string> {
  const dir = path.join(ROOT, 'supabase/migrations');
  const arquivos = fs.readdirSync(dir).filter((f) => f.startsWith('20260416180547_'));
  expect(arquivos.length).toBeGreaterThan(0);
  const sql = arquivos.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  const inicio = sql.indexOf('INSERT INTO public.permissions');
  expect(inicio).toBeGreaterThanOrEqual(0);
  const bloco = sql.slice(inicio, sql.indexOf('ON CONFLICT', inicio));
  const chaves = new Set<string>();
  const re = /\('([a-z_]+\.[a-z_]+)'/gu;
  let m;
  while ((m = re.exec(bloco)) !== null) chaves.add(m[1]);
  return chaves;
}

/** Permissoes declaradas em `PermissionKey` no `rbacService`. */
function permissoesDoTipo(): Set<string> {
  const src = fs.readFileSync(path.join(ROOT, 'src/services/rbacService.ts'), 'utf8');
  const inicio = src.indexOf('export type PermissionKey');
  expect(inicio).toBeGreaterThanOrEqual(0);
  const bloco = src.slice(inicio, src.indexOf(';', inicio));
  const chaves = new Set<string>();
  const re = /'([a-z_]+\.[a-z_]+)'/gu;
  let m;
  while ((m = re.exec(bloco)) !== null) chaves.add(m[1]);
  return chaves;
}

describe('RBAC -- mapa rota -> permissao', () => {
  const rotas = lerRotas(APP);
  const guardadas = rotas.filter((r) => r.permission !== null);

  it('o App.tsx continua tendo as 153 rotas de referencia', () => {
    // Se este numero mudar, a rota mudou: atualize o mapa ACIMA de proposito.
    expect(rotas.length).toBe(153);
  });

  it('cada rota guardada exige exatamente a permissao do mapa (e vice-versa)', () => {
    const real: Record<string, string> = {};
    for (const r of guardadas) {
      // Mesma rota em dois lugares: fica a primeira, e o teste abaixo denuncia.
      real[r.path] ??= r.permission as string;
    }
    expect(real).toEqual(MAPA_ESPERADO);
  });

  it('rota sem guarda so passa se estiver na lista consciente', () => {
    const semGuarda = rotas.filter((r) => r.permission === null).map((r) => r.path);
    const naoDeclaradas = semGuarda.filter((p) => !SEM_GUARDA_CONSCIENTE.has(p));
    expect(naoDeclaradas).toEqual([]);
  });

  it('a lista de rotas sem guarda nao tem sobra (rota removida sai da lista)', () => {
    const paths = new Set(rotas.map((r) => r.path));
    const obsoletas = [...SEM_GUARDA_CONSCIENTE].filter((p) => !paths.has(p));
    expect(obsoletas).toEqual([]);
  });

  it('toda permissao usada em rota existe no tipo PermissionKey', () => {
    const tipo = permissoesDoTipo();
    const usadas = new Set(Object.values(MAPA_ESPERADO));
    expect([...usadas].filter((p) => !tipo.has(p))).toEqual([]);
  });

  it('toda permissao usada em rota existe no seed de permissions', () => {
    // A que pega o erro da etapa 122: permissao no codigo e ausente no banco tranca
    // todos os papeis MENOS workspace_admin, e quem testa e quase sempre admin.
    const seed = permissoesDoSeed();
    expect(seed.size).toBeGreaterThan(30);
    const usadas = new Set(Object.values(MAPA_ESPERADO));
    expect([...usadas].filter((p) => !seed.has(p))).toEqual([]);
  });
});
