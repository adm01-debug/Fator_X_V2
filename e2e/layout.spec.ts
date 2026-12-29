/**
 * Etapa 150 do `docs/auditoria-design/PLANO-150.md`.
 *
 * O unico teste visual do repositorio cobria so as telas publicas (`visual.spec.ts:16`).
 * Nenhum teste percebia quando uma tela interna passava a rolar para o lado, quando o
 * titulo voltava a crescer ou quando um texto caia abaixo do minimo legivel. Este abre
 * as telas mais usadas em tres larguras e mede quatro coisas:
 *
 *  1. sem rolagem lateral (`scrollWidth` nao passa da janela);
 *  2. exatamente um `h1` por tela e com no maximo 28 px;
 *  3. nenhum texto abaixo de 12 px;
 *  4. contraste minimo de 3:1 para texto grande e 4.5:1 para texto normal.
 *
 * Respostas simuladas (`page.route`) em vez de Supabase real: o teste roda em CI sem
 * segredo e o objeto e o layout, nao a consulta. Dado extremo e o que quebra layout:
 * nome longo, valor enorme, lista grande.
 *
 * Aceite da etapa: reintroduzir `text-5xl` no `PageHeader` faz o teste falhar (o `h1`
 * passa de 28 px). Rodar: `npx playwright test e2e/layout.spec.ts`.
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SESSAO_FALSA = {
  access_token: 'layout-e2e-token',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  refresh_token: 'layout-e2e-refresh',
  user: {
    id: '00000000-0000-4000-8000-000000000001',
    aud: 'authenticated',
    role: 'authenticated',
    email: 'layout-e2e@exemplo.local',
    email_confirmed_at: '2026-01-01T00:00:00Z',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { role: 'owner', full_name: 'Teste de Layout' },
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
};

/** Nome absurdo de proposito: e o que estoura a coluna. */
const TEXTO_EXTREMO = 'Agente-Orquestrador-De-Alta-Disponibilidade-Com-Nome-Extremamente-Longo';

/** Linhas suficientes para forcar a tabela a querer crescer. */
const LINHAS = Array.from({ length: 40 }, (_, i) => ({
  id: `00000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  name: i === 0 ? TEXTO_EXTREMO : `Agente ${i + 1}`,
  title: i === 0 ? TEXTO_EXTREMO : `Agente ${i + 1}`,
  status: ['active', 'running', 'completed', 'failed'][i % 4],
  description: TEXTO_EXTREMO,
  value: 1234567890.12,
  cost_usd: 1234567.89,
  tokens: 999999999,
  total: 999999999,
  count: 999999999,
  model: 'gpt-4o-mini-com-nome-de-modelo-bem-comprido',
  metric: 1.23456789,
  success: i % 2 === 0,
}));

const LARGURAS = [
  { nome: '375 (celular)', width: 375, height: 812 },
  { nome: '1366 (notebook)', width: 1366, height: 768 },
  { nome: '1920 (monitor)', width: 1920, height: 1080 },
];

/** As telas mais usadas do sistema. */
const TELAS = [
  '/',
  '/agents',
  '/agents/new',
  '/agents/templates',
  '/knowledge',
  '/knowledge-management',
  '/memory',
  '/tools',
  '/mcp-servers',
  '/prompts',
  '/workflows',
  '/automation',
  '/evaluations',
  '/monitoring',
  '/data-storage',
  '/datahub',
  '/crm',
  '/deployments',
  '/budgets',
  '/governance',
  '/security',
  '/admin',
  '/docs/typography',
];

const ORIGEM = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:8301';
/** Ref do projeto Supabase, para montar a chave de sessão no localStorage. */
function refDoProjeto(): string {
  const daEnv = process.env.VITE_SUPABASE_URL;
  if (daEnv) {
    try {
      return new URL(daEnv).hostname.split('.')[0];
    } catch {
      /* segue para o .env.local */
    }
  }
  // O processo do Playwright não herda as VITE_* do dev server; lê o mesmo arquivo
  // que o Vite lê, para a chave de storage nunca divergir da que o app usa.
  try {
    const env = readFileSync(join(process.cwd(), '.env.local'), 'utf8');
    const linha = env.split('\n').find((l) => l.startsWith('VITE_SUPABASE_URL='));
    const url = linha?.split('=')[1]?.trim();
    if (url) return new URL(url).hostname.split('.')[0];
  } catch {
    /* sem .env.local: usa o fallback */
  }
  return 'placeholder';
}

const CHAVE_SESSAO = `sb-${refDoProjeto()}-auth-token`;

/** Ultimo segmento do caminho REST: o nome da tabela consultada. */
function tabelaDe(url: string): string {
  return new URL(url).pathname.split('/').pop() ?? '';
}

const WORKSPACE_E2E = '00000000-0000-4000-8000-00000000e2e0';

/** Permissoes que o app conhece (`PermissionKey` em `services/rbacService`). */
const PERMISSOES_E2E = [
  'agents.create', 'agents.read', 'agents.update', 'agents.delete', 'agents.deploy', 'agents.test',
  'workflows.create', 'workflows.read', 'workflows.update', 'workflows.delete', 'workflows.execute',
  'knowledge.read', 'knowledge.write', 'knowledge.delete', 'knowledge.manage',
  'oracle.query', 'oracle.configure', 'oracle.history', 'oracle.write',
  'datahub.read', 'datahub.write', 'datahub.connections',
  'team.read', 'team.invite', 'team.remove', 'team.roles',
  'settings.read', 'settings.write', 'settings.api_keys', 'settings.billing',
  'monitoring.read', 'monitoring.traces', 'monitoring.audit',
  'tools.read', 'tools.write', 'integrations.read', 'integrations.write',
  'security.read', 'security.write', 'compliance.read', 'compliance.manage',
  'governance.write', 'code.execute', 'payouts.manage',
];

/**
 * Traduz a tabela consultada pelo RBAC na resposta que o guarda espera.
 * Devolve `null` para qualquer outra tabela, que cai na resposta generica.
 */
function respostaRbac(url: string): unknown[] | null {
  const tabela = new URL(url).pathname.split('/').pop() ?? '';
  if (tabela === 'workspace_members') return [{ workspace_id: WORKSPACE_E2E }];
  if (tabela === 'user_roles') return [{ role_key: 'workspace_admin', workspace_id: WORKSPACE_E2E }];
  if (tabela === 'roles') return [{ id: 'papel-admin-e2e', key: 'workspace_admin' }];
  if (tabela === 'role_permissions') return PERMISSOES_E2E.map((_, i) => ({ permission_id: `perm-${i}` }));
  if (tabela === 'permissions') return PERMISSOES_E2E.map((key) => ({ key }));
  return null;
}

/**
 * Tabelas que o app consulta com `accept: application/vnd.pgrst.object+json`
 * esperam UM objeto. As demais esperam lista; responder objeto onde se espera
 * lista faz o app quebrar com `X.filter is not a function`.
 */
const TABELAS_OBJETO = new Set(['roles', 'user_roles']);

async function prepararPagina(page: Page) {
  await page.addInitScript(
    ([chave, sessao]) => {
      window.localStorage.setItem(chave, JSON.stringify(sessao));
    },
    [CHAVE_SESSAO, SESSAO_FALSA] as const,
  );

  // Toda chamada ao Supabase devolve lista vazia ou o dado extremo; nada de rede real.
  await page.route('**/rest/v1/**', async (rota) => {
    const url = rota.request().url();
    const cabecalhos = rota.request().headers();
    const aceitaObjeto = (cabecalhos['accept'] ?? '').includes('vnd.pgrst.object');
    const corpo = aceitaObjeto ? (LINHAS[0] ?? null) : LINHAS;
    if (url.includes('rpc/')) {
      await rota.fulfill({ status: 200, contentType: 'application/json', body: 'null' });
      return;
    }
    // Sem isto 44 rotas caem em "Acesso Restrito": o guarda RBAC precisa de
    // workspace, papel e permissoes. A sessao simulada e administradora.
    const tabela = tabelaDe(url);
    const rbac = respostaRbac(url);
    if (rbac) {
      // `user_roles` e `roles` sao buscadas com `single()`: precisam de objeto.
      const corpoRbac = TABELAS_OBJETO.has(tabela) ? (rbac[0] ?? null) : rbac;
      await rota.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(corpoRbac),
        headers: { 'content-range': `0-${rbac.length - 1}/${rbac.length}` },
      });
      return;
    }
    const ehObjeto = TABELAS_OBJETO.has(tabela);
    const resposta = ehObjeto ? (Array.isArray(corpo) ? (corpo[0] ?? null) : corpo) : corpo;
    await rota.fulfill({
      status: ehObjeto && !resposta ? 406 : 200,
      contentType: 'application/json',
      body: JSON.stringify(resposta),
      headers: { 'content-range': `0-${LINHAS.length - 1}/${LINHAS.length}` },
    });
  });

  // `memory-tools` devolve `{ memories: [...] }`. Devolver `{}` fazia a tela
  // receber entrada sem `content` e quebrar em `entry.content.slice`.
  await page.route('**/functions/v1/**', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ memories: LINHAS }),
    }),
  );
  await page.route('**/auth/v1/**', (rota) => {
    if (rota.request().url().includes('/user')) {
      return rota.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(SESSAO_FALSA.user),
      });
    }
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(SESSAO_FALSA),
    });
  });
  await page.route('**/realtime/v1/**', (rota) => rota.abort());
}

/** Mede o que a etapa pede. Devolve a lista de problemas, vazia quando esta tudo bem. */
async function medir(page: Page) {
  return page.evaluate(() => {
    const problemas: string[] = [];

    const janela = document.documentElement.clientWidth;
    const rolagem = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
    if (rolagem > janela + 1) {
      problemas.push(`rolagem lateral: ${rolagem}px para ${janela}px de janela`);
    }

    const h1s = [...document.querySelectorAll('h1')];
    if (h1s.length !== 1) problemas.push(`${h1s.length} titulos h1 na tela (esperado 1)`);
    for (const h1 of h1s) {
      const tamanho = parseFloat(getComputedStyle(h1).fontSize);
      if (tamanho > 28.5) problemas.push(`h1 com ${tamanho}px (teto 28px)`);
    }

    const pequenos = new Set<string>();
    for (const el of [...document.querySelectorAll('body *')]) {
      if (!el.textContent?.trim()) continue;
      const estilo = getComputedStyle(el);
      if (estilo.display === 'none' || estilo.visibility === 'hidden') continue;
      const tamanho = parseFloat(estilo.fontSize);
      if (tamanho > 0 && tamanho < 11.5) {
        pequenos.add(
          `${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 24)}" ${tamanho}px`,
        );
      }
    }
    if (pequenos.size) {
      problemas.push(`texto abaixo de 12px: ${[...pequenos].slice(0, 4).join(' | ')}`);
    }

    // Elementos cujo texto nao e pintado pelo `color`: gradiente recortado,
    // icone sem rotulo, ou nenhum texto proprio. Medir `color` neles nao diz nada.
    const semCorPropria = (el: Element) => {
      const estilo = getComputedStyle(el);
      return (
        estilo.webkitTextFillColor === 'rgba(0, 0, 0, 0)' ||
        `${el.className}`.includes('bg-clip-text')
      );
    };

    const paraRgb = (cor: string) => {
      const n = cor.match(/[\d.]+/g)?.map(Number) ?? [];
      return { r: n[0] ?? 0, g: n[1] ?? 0, b: n[2] ?? 0, a: n[3] ?? 1 };
    };
    const luminancia = ({ r, g, b }: { r: number; g: number; b: number }) => {
      const canal = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
    };
    const fundoDe = (el: Element | null): string => {
      let atual: Element | null = el;
      while (atual) {
        const cor = paraRgb(getComputedStyle(atual).backgroundColor);
        if (cor.a > 0.5) return `rgb(${cor.r}, ${cor.g}, ${cor.b})`;
        atual = atual.parentElement;
      }
      return 'rgb(0, 0, 0)';
    };

    const baixos = new Set<string>();
    const semTinta = new Set<string>();
    const amostra = [
      ...document.querySelectorAll(
        'body p, body span, body td, body a, body h1, body h2, body h3, body label, body button',
      ),
    ];
    for (const el of amostra.slice(0, 400)) {
      if (!el.textContent?.trim()) continue;
      const estilo = getComputedStyle(el);
      if (estilo.display === 'none' || estilo.visibility === 'hidden') continue;
      if (Number(estilo.opacity) < 0.5) continue;
      const frente = paraRgb(estilo.color);
      // Texto pintado por gradiente (`bg-clip-text text-transparent`) tem
      // `color` transparente: a cor real vem da imagem de fundo, nao daqui.
      // Medir como preto contra fundo escuro dava 1.00:1 falso.
      if (frente.a < 0.1 || semCorPropria(el)) {
        semTinta.add(
          `${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 30)}" color=${estilo.color}`,
        );
        continue;
      }
      const fundo = paraRgb(fundoDe(el.parentElement));
      const l1 = luminancia(frente);
      const l2 = luminancia(fundo);
      const razao = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      const tamanho = parseFloat(estilo.fontSize);
      const negrito = Number(estilo.fontWeight) >= 700;
      const grande = tamanho >= 24 || (tamanho >= 18.66 && negrito);
      const minimo = grande ? 3 : 4.5;
      if (razao < minimo - 0.05) {
        baixos.add(`"${el.textContent.trim().slice(0, 20)}" ${razao.toFixed(2)}:1 (min ${minimo})`);
      }
    }
    if (baixos.size) {
      problemas.push(`contraste abaixo do minimo: ${[...baixos].slice(0, 4).join(' | ')}`);
    }
    if (semTinta.size) {
      problemas.push(`texto sem cor de tinta: ${[...semTinta].slice(0, 4).join(' | ')}`);
    }

    return problemas;
  });
}

test.describe('Layout — nenhuma tela rola de lado nem encolhe o texto', () => {
  for (const tela of TELAS) {
    for (const largura of LARGURAS) {
      test(`${tela} em ${largura.nome}`, async ({ page }) => {
        await page.setViewportSize({ width: largura.width, height: largura.height });
        await prepararPagina(page);
        page.on('pageerror', (e) => console.log('PAGEERROR', tela, (e.stack ?? '').split('\n').slice(0, 4).join(' << ')));
        const origem = ORIGEM.replace(/\/+$/, '');
        await page.goto(origem + tela, { waitUntil: 'networkidle', timeout: 60_000 });

        // Sem sessao valida a guarda manda para /auth: nesse caso nao ha o que medir.
        // Comparacao por caminho exato: `includes('/auth')` casaria com `/agents`,
        // `/automation` e `/authoring` e pularia telas que renderizaram normalmente.
        if (new URL(page.url()).pathname === '/auth') {
          test.skip(
            true,
            'guarda de autenticacao redirecionou; medir exige sessao simulada valida',
          );
        }

        await page.waitForLoadState('networkidle');
        // Telas com carregamento em cascata montam o cabecalho depois do primeiro
        // networkidle; sem esta espera o `h1` ainda nao existe e a medicao mente.
        await page
          .waitForFunction(() => document.querySelector('h1') !== null, undefined, { timeout: 15_000 })
          .catch(() => undefined);
        await page.waitForTimeout(600);

        const problemas = await medir(page);
        if (problemas.some((x) => x.includes('titulos h1'))) {
          const diag = await page.evaluate(() => ({
            url: location.pathname,
            h1: document.querySelectorAll('h1').length,
            h2: [...document.querySelectorAll('h2')].map((e) => e.textContent?.trim().slice(0, 40)),
            main: document.querySelector('main')?.className?.slice(0, 60),
            txt: document.body.innerText.slice(0, 160).replace(/\n/g, ' | '),
          }));
          console.log('DIAG', tela, JSON.stringify(diag));
        }
        expect(problemas, `${tela} em ${largura.width}px`).toEqual([]);
      });
    }
  }
});
