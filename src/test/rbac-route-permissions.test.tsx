import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 119 do `docs/qa/04-PLANO.md` (base das etapas 120, 121, 099 e 100).
 *
 * **Esta etapa não muda comportamento.** O mapa abaixo é o estado ATUAL, congelado.
 * O valor é que as etapas seguintes passam a ser diffs neste arquivo — revisáveis linha
 * a linha, inclusive por quem não é dev, porque cada linha é "esta tela exige esta
 * permissão".
 *
 * Os dois mapas são **literais**, de propósito. O plano alerta: gerar o esperado a
 * partir do `App.tsx` em tempo de teste faria o teste passar sempre e não verificar
 * nada — é o mesmo defeito da baseline visual regravada antes da comparação. Mudar uma
 * rota exige editar este arquivo no mesmo commit.
 *
 * Medido em 02/12/2026 no `App.tsx` da `main`: **153 rotas com `path`, 36 com guarda de
 * permissão, 117 sem.** (O plano registra 151/38 e 26 em `settings.api_keys`; o medido é
 * 153/36 e 25.)
 *
 * Etapa 120 guardou as 8 rotas de alto risco: agora são **44 com guarda, 109 sem**. As 8
 * linhas novas de `MAPA_ESPERADO` (logo depois de `/approvals`) sao as 8 decisoes desta
 * etapa; o plano manda que o diff do teste seja essa lista.
 */

/** Rota → permissão exigida. Estado atual, escrito à mão. */
const MAPA_ESPERADO: Record<string, string> = {
  '/admin': 'team.roles',
  '/security': 'monitoring.audit',
  '/security/performance': 'monitoring.audit',
  '/team': 'team.read',
  '/billing': 'settings.billing',
  '/settings': 'settings.read',
  '/settings/budget': 'settings.billing',
  '/settings/slack': 'settings.read',
  '/lgpd': 'monitoring.audit',
  '/lgpd-governanca': 'monitoring.audit',
  '/approvals': 'agents.deploy',
  '/governance': 'team.roles',
  '/budgets': 'settings.billing',
  '/deployments': 'agents.deploy',
  '/browser-agent': 'workflows.execute',
  '/computer-use': 'workflows.execute',
  '/canary': 'agents.deploy',
  '/code-interpreter': 'workflows.execute',
  '/creator-payouts': 'settings.billing',
  '/skills/harvest': 'team.roles',
  '/rbac/roles': 'team.roles',
  '/rbac/roles/:roleKey': 'team.roles',
  '/rbac/permissions': 'team.roles',
  '/sso': 'settings.write',
  '/residency': 'settings.write',
  '/compliance-reports': 'monitoring.audit',
  '/compliance-frameworks': 'monitoring.audit',
  '/security/secrets-rotation': 'settings.api_keys',
  '/security/forensic-snapshots': 'monitoring.audit',
  '/observability/chaos': 'monitoring.audit',
  '/observability/dr-drills': 'monitoring.audit',
  '/security/sbom': 'monitoring.audit',
  '/security/vulnerabilities': 'monitoring.audit',
  '/security/pentests': 'monitoring.audit',
  '/security/pentest-findings': 'monitoring.audit',
  '/security/risks': 'monitoring.audit',
  '/security/vendors': 'monitoring.audit',
  '/security/bcp': 'monitoring.audit',
  '/security/changes': 'monitoring.audit',
  '/security/ir': 'monitoring.audit',
  '/security/assets': 'monitoring.audit',
  '/security/ip-whitelist': 'settings.write',
  '/governance/freeze-windows': 'settings.write',
  '/security/bcp-tests': 'monitoring.audit',
};

/**
 * Rotas que conscientemente NÃO têm guarda de permissão hoje.
 *
 * Esta lista é o mecanismo que pega a 154ª rota: uma rota nova sem guarda e fora desta
 * lista reprova o teste, e quem a adicionar tem de decidir explicitamente se ela entra
 * aqui ou no mapa acima.
 *
 * Estar nesta lista NÃO significa que a rota está correta — significa que a ausência de
 * guarda é conhecida. As etapas 120 e 121 movem entradas daqui para o mapa.
 */
const SEM_GUARDA_CONHECIDAS: string[] = [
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
];

/**
 * Permissões que EXISTEM em `public.permissions` no banco de produção.
 *
 * Medido em 02/12/2026 (`select key from public.permissions`): **32 chaves**.
 *
 * Por que isto é literal e não lido do banco: teste unitário não fala com produção. E
 * por que importa tanto: `useRBAC.ts` libera tudo para `workspace_admin` por desenho
 * (ADR-005). Logo, uma permissão que não existe no banco **nega para todos os outros
 * papéis e o admin não nota** — e quem testa é quase sempre admin. Esse erro passa
 * calado, e é o que esta lista pega.
 *
 * MEDIDO TAMBÉM: `rbacService.ts` declara 37 permissões, 5 das quais NÃO existem no
 * banco — `integrations.read`, `integrations.write`, `oracle.write`, `tools.read`,
 * `tools.write`. Nenhuma das 5 está em uso em rota hoje (conferido), então nenhuma tela
 * está trancada por isso. Se alguma entrar no mapa acima antes de existir no banco,
 * o caso `(b)` reprova.
 */
const PERMISSOES_NO_BANCO: string[] = [
  'agents.create',
  'agents.delete',
  'agents.deploy',
  'agents.read',
  'agents.test',
  'agents.update',
  'datahub.connections',
  'datahub.read',
  'datahub.write',
  'knowledge.delete',
  'knowledge.manage',
  'knowledge.read',
  'knowledge.write',
  'monitoring.audit',
  'monitoring.read',
  'monitoring.traces',
  'oracle.configure',
  'oracle.history',
  'oracle.query',
  'settings.api_keys',
  'settings.billing',
  'settings.read',
  'settings.write',
  'team.invite',
  'team.read',
  'team.remove',
  'team.roles',
  'workflows.create',
  'workflows.delete',
  'workflows.execute',
  'workflows.read',
  'workflows.update',
];

const SEED_PERMISSOES =
  'supabase/migrations/20260416180547_5555d03a-f522-4dc7-b8d1-dd9e75dd07c8.sql';

function lerApp(): string {
  return readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
}

/**
 * Extrai os pares (path, permission) do `App.tsx`.
 *
 * Armadilha registrada no plano: o guard fica DENTRO do `SafePage`
 * (`<SafePage><ProtectedRoute permission="…">`), então procurar `permission=` logo
 * depois de `element=` acha rota sem guarda onde há guarda. Aqui o bloco de cada
 * `<Route>` é fatiado até o próximo `<Route>` e `permission=` é procurado no bloco
 * inteiro, qualquer que seja o aninhamento.
 */
function extrairRotas(src: string): { comGuarda: Record<string, string>; semGuarda: string[] } {
  const blocos = src.match(/<Route\b[\s\S]*?(?=<Route\b|<\/Routes>)/g) ?? [];
  const comGuarda: Record<string, string> = {};
  const semGuarda: string[] = [];
  for (const bloco of blocos) {
    const path = bloco.match(/path="([^"]*)"/)?.[1];
    if (path === undefined) continue;
    const perm = bloco.match(/permission="([^"]*)"/)?.[1];
    if (perm !== undefined) comGuarda[path] = perm;
    else semGuarda.push(path);
  }
  return { comGuarda, semGuarda };
}

describe('mapa rota → permissão (congelado)', () => {
  it('o App.tsx tem exatamente o mapa esperado', () => {
    const { comGuarda } = extrairRotas(lerApp());
    // Comparar os dois sentidos dá mensagem útil quando alguém muda uma rota.
    const soNoApp = Object.keys(comGuarda).filter((p) => !(p in MAPA_ESPERADO));
    const soNoEsperado = Object.keys(MAPA_ESPERADO).filter((p) => !(p in comGuarda));
    expect(soNoApp, 'rota com guarda nova que não está no mapa deste arquivo').toEqual([]);
    expect(soNoEsperado, 'rota do mapa deste arquivo que desapareceu do App.tsx').toEqual([]);
    expect(comGuarda).toEqual(MAPA_ESPERADO);
  });

  it('(a) toda permissão usada em rota existe em PermissionKey', () => {
    const rbac = readFileSync(resolve(process.cwd(), 'src/services/rbacService.ts'), 'utf-8');
    for (const perm of new Set(Object.values(MAPA_ESPERADO))) {
      expect(rbac, `${perm} não está declarada em rbacService.ts`).toContain(`'${perm}'`);
    }
  });

  it('(b) toda permissão usada em rota existe no seed E no banco de produção', () => {
    const seed = readFileSync(resolve(process.cwd(), SEED_PERMISSOES), 'utf-8');
    for (const perm of new Set(Object.values(MAPA_ESPERADO))) {
      expect(seed, `${perm} não está no seed de permissões`).toContain(`'${perm}'`);
      expect(
        PERMISSOES_NO_BANCO,
        `${perm} não existe em public.permissions: a guarda nega para todos os papéis, menos workspace_admin, e o admin não nota`,
      ).toContain(perm);
    }
  });

  it('(c) toda rota sem guarda está na lista de conhecidas', () => {
    const { semGuarda } = extrairRotas(lerApp());
    const novas = semGuarda.filter((p) => !SEM_GUARDA_CONHECIDAS.includes(p));
    expect(
      novas,
      'rota nova sem guarda de permissão: decida se ela entra no MAPA_ESPERADO ou em SEM_GUARDA_CONHECIDAS',
    ).toEqual([]);
  });

  it('settings.api_keys sobrou só onde é chave de verdade', () => {
    /*
     * Etapa 121 do `docs/qa/04-PLANO.md` (RBAC-01), grupo 3 de 3. A permissão
     * "Gerenciar API Keys" cobria 25 rotas; agora cobre uma — a rotação de segredo,
     * que é literalmente chave. Este caso é o que impede a cópia-e-cola de voltar.
     *
     * Desvio declarado: o passo 5 do plano pede um `// TODO etapa 122` em cada grupo.
     * A regra do repositório proíbe deixar TODO em código, então o registro fica aqui,
     * uma vez, em vez de espalhado por 25 blocos de `Route`. As chaves que a etapa 122
     * criaria e que substituiriam as escolhidas agora, quando houver migration:
     * `security.read` (no lugar de `monitoring.audit` nas 20 telas de registro),
     * `compliance.manage` e `governance.write` (no lugar de `settings.write` nas 4 de
     * configuração de plataforma).
     */
    const src = lerApp();
    const ocorrencias = src.match(/permission="settings\.api_keys"/g) ?? [];
    expect(ocorrencias, 'settings.api_keys voltou a ser copiada para outras rotas').toHaveLength(1);
    const { comGuarda } = extrairRotas(src);
    expect(Object.entries(comGuarda).filter(([, perm]) => perm === 'settings.api_keys')).toEqual([
      ['/security/secrets-rotation', 'settings.api_keys'],
    ]);
  });

  it('a contagem medida não mudou sem alguém notar', () => {
    const { comGuarda, semGuarda } = extrairRotas(lerApp());
    expect(Object.keys(comGuarda)).toHaveLength(44);
    expect(new Set(semGuarda).size).toBe(SEM_GUARDA_CONHECIDAS.length);
    expect(Object.keys(comGuarda).length + new Set(semGuarda).size).toBe(153);
  });
});
