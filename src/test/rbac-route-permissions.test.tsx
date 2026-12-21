/**
 * Etapa 119 do `docs/qa/04-PLANO.md` (RBAC-01, RBAC-02) -- o mapa rota -> permissao,
 * congelado.
 *
 * `src/App.tsx` tem 151 rotas e o guard foi copiado de rota em rota; nada no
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
  '/admin': 'governance.write',
  '/approvals': 'agents.deploy',
  '/billing': 'settings.billing',
  '/browser-agent': 'tools.write',
  '/budgets': 'settings.billing',
  '/canary': 'agents.deploy',
  '/code-interpreter': 'code.execute',
  '/compliance-frameworks': 'compliance.read',
  '/compliance-reports': 'compliance.read',
  '/computer-use': 'code.execute',
  '/creator-payouts': 'settings.billing',
  '/deployments': 'agents.deploy',
  '/governance': 'governance.write',
  '/governance/freeze-windows': 'governance.write',
  '/lgpd': 'compliance.read',
  '/lgpd-governanca': 'compliance.manage',
  '/observability/chaos': 'security.write',
  '/observability/dr-drills': 'security.write',
  '/rbac/permissions': 'team.roles',
  '/rbac/roles': 'team.roles',
  '/rbac/roles/:roleKey': 'team.roles',
  '/residency': 'governance.write',
  '/security': 'security.read',
  '/security/assets': 'security.write',
  '/security/bcp': 'security.write',
  '/security/bcp-tests': 'security.write',
  '/security/changes': 'security.write',
  '/security/forensic-snapshots': 'security.write',
  '/security/ip-whitelist': 'security.write',
  '/security/ir': 'security.write',
  '/security/pentest-findings': 'security.read',
  '/security/pentests': 'security.read',
  '/security/performance': 'security.write',
  '/security/risks': 'security.write',
  '/security/sbom': 'security.read',
  '/security/secrets-rotation': 'settings.api_keys',
  '/security/vendors': 'security.write',
  '/security/vulnerabilities': 'security.read',
  '/settings': 'settings.read',
  '/settings/budget': 'settings.billing',
  '/settings/creditos-ia': 'settings.billing',
  '/settings/slack': 'settings.read',
  '/skills/harvest': 'governance.write',
  '/sso': 'governance.write',
  '/team': 'team.read',
};

/**
 * Etapa 122 -- a permissao vem do que a tela FAZ, nao do modulo em que ela mora:
 * registro/consulta -> *.read; configuracao e gestao -> *.write / *.manage.
 * /security/ir, /security/risks e afins continuam security.write porque
 * editam incidente e risco, ainda que sejam paginas de "listagem".
 */
/**
 * Rotas que conscientemente NAO tem guarda. Rota nova sem guarda e sem estar aqui
 * reprova o teste -- e o unico jeito de o 154o item nao nascer esquecido.
 */
const SEM_GUARDA_CONSCIENTE = new Set<string>([
  '*',
  '/',
  '/a2a',
  '/ab-test',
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
  '/builder/:id',
  '/chat',
  '/chat/:agentId',
  '/cost-optimizer',
  '/cost-simulator',
  '/creditos-ia',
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
  '/portal/agente',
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
    const abertura = linhas.slice(Math.max(0, i - 2), i + 1).join('\n');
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

/** Permissoes declaradas no seed de `permissions`, lendo todas as migrations em ordem. */
function permissoesDoSeed(): Set<string> {
  const dir = path.join(ROOT, 'supabase/migrations');
  const arquivos = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const chaves = new Set<string>();
  for (const f of arquivos) {
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    const re = /INSERT INTO public\.permissions[\s\S]*?;/gu;
    for (const bloco of sql.match(re) ?? []) {
      const reChave = /\('([a-z_]+\.[a-z_]+)'/gu;
      let m;
      while ((m = reChave.exec(bloco)) !== null) chaves.add(m[1]);
    }
  }
  // O seed de 2026-04 continua sendo a base; a etapa 122 acrescentou as demais em
  // migration propria, e `db drift` so confirma depois de aplicada.
  expect(chaves.size).toBeGreaterThan(30);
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

<<<<<<< HEAD
  it('o App.tsx continua tendo as 153 rotas de referencia', () => {
    // Se este numero mudar, a rota mudou: atualize o mapa ACIMA de proposito.
    // 153 = 150 da etapa 119 + `/portal/agente` (porta unica de agentes por cargo)
    // + `/creditos-ia` (carteira do colaborador) e `/settings/creditos-ia`
    // (painel do Coordenador de TI).
    expect(rotas.length).toBe(153);
=======
  it('o App.tsx continua tendo as 152 rotas de referencia', () => {
    // Se este numero mudar, a rota mudou: atualize o mapa ACIMA de proposito.
    // 152 = 150 ate a etapa anterior + `/creditos-ia` (carteira do colaborador,
    // so exige sessao) e `/settings/creditos-ia` (painel do Coordenador de TI).
    expect(rotas.length).toBe(152);
>>>>>>> claude/feat-ia-creditos-carteira-261214-2300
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

  it('nenhuma tela que escreve fica atras de permissao de visualizacao', () => {
    /*
     * As permissoes de categoria `view` no banco de producao sao `monitoring.audit`,
     * `monitoring.read`, `monitoring.traces`, `settings.billing` e `oracle.history`.
     * O papel **Auditor** possui as tres de `monitoring`. Como a RLS dessas tabelas
     * nao consulta papel, deixar uma tela com escrita atras de uma delas e entregar
     * a escrita ao Auditor.
     */
    const SOMENTE_LEITURA_NO_BANCO = ['monitoring.audit', 'monitoring.read', 'monitoring.traces'];
    // Medido em 02/12/2026: as unicas telas de /security sem nenhuma escrita.
    const SEM_ESCRITA = ['/security', '/security/forensic-snapshots', '/security/bcp-tests'];
    const suspeitas = guardadas
      .filter((r) => SOMENTE_LEITURA_NO_BANCO.includes(r.permission as string))
      .map((r) => r.path)
      .filter((p) => p.startsWith('/security') && !SEM_ESCRITA.includes(p));
    expect(
      suspeitas,
      'rota de /security atras de permissao de visualizacao: confirme que a tela nao escreve antes de aceitar',
    ).toEqual([]);
  });
});
