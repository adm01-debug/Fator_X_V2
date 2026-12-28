/**
 * Backend Supabase simulado para E2E de fluxos autenticados.
 *
 * Intercepta auth, PostgREST, edge functions e realtime no navegador: o spec roda o
 * app de verdade sem tocar em banco nenhum, então não cria usuário nem linha em
 * produção e não depende de service_role. O que se prova aqui é a tela (rota,
 * consulta enviada, gravação enviada e estado renderizado), não a RLS.
 */
import { randomUUID } from 'node:crypto';
import { expect, type Page, type Route } from '@playwright/test';

export type Linha = Record<string, unknown>;

export interface ChamadaDeFuncao {
  funcao: string;
  corpo: Linha;
}

export interface BackendSimulado {
  tabelas: Record<string, Linha[]>;
  chamadas: ChamadaDeFuncao[];
}

type Funcao = (corpo: Linha, backend: BackendSimulado) => unknown;

interface Opcoes {
  tabelas?: Record<string, Linha[]>;
  funcoes?: Record<string, Funcao>;
}

export const USUARIO_ID = '11111111-1111-4111-8111-111111111111';
export const WORKSPACE_ID = '22222222-2222-4222-8222-222222222222';
const EMAIL = 'pessoa@e2e-tests.invalid';

/** O app só liga o auth quando o build tem a URL e a chave do Supabase. */
export const SEM_SUPABASE_NO_BUILD =
  !process.env.VITE_SUPABASE_URL || !process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const MOTIVO_SEM_SUPABASE =
  'defina VITE_SUPABASE_URL=https://<qualquer>.supabase.co (a CSP barra outro domínio) e VITE_SUPABASE_PUBLISHABLE_KEY=<qualquer>';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,HEAD,POST,PATCH,PUT,DELETE,OPTIONS',
  'access-control-expose-headers': 'content-range',
};

function sessaoSimulada() {
  const expira = Math.floor(Date.now() / 1000) + 3600;
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const usuario = {
    id: USUARIO_ID,
    email: EMAIL,
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: {},
    user_metadata: {},
    created_at: '2026-01-01T00:00:00Z',
  };
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
    sub: USUARIO_ID,
    email: EMAIL,
    role: 'authenticated',
    exp: expira,
  })}.${b64('assinatura')}`;
  return {
    access_token: token,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expira,
    refresh_token: 'refresh-simulado',
    user: usuario,
  };
}

/** Só os operadores que os fluxos cobertos usam; os demais não filtram. */
function filtrar(linhas: Linha[], params: URLSearchParams): Linha[] {
  let saida = linhas;
  for (const [coluna, filtro] of params) {
    if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(coluna)) continue;
    if (filtro.startsWith('eq.')) {
      saida = saida.filter((l) => String(l[coluna]) === filtro.slice(3));
    } else if (filtro.startsWith('in.(')) {
      const aceitos = filtro
        .slice(4, -1)
        .split(',')
        .map((v) => v.replace(/^"|"$/g, ''));
      saida = saida.filter((l) => aceitos.includes(String(l[coluna])));
    }
  }
  return saida;
}

export async function prepararBackend(page: Page, opcoes: Opcoes = {}): Promise<BackendSimulado> {
  const backend: BackendSimulado = {
    tabelas: {
      workspaces: [{ id: WORKSPACE_ID, name: 'Workspace E2E' }],
      workspace_members: [
        {
          id: 'm1',
          workspace_id: WORKSPACE_ID,
          user_id: USUARIO_ID,
          role: 'admin',
          workspaces: { id: WORKSPACE_ID, name: 'Workspace E2E' },
        },
      ],
      roles: [{ id: 'r1', key: 'workspace_admin' }],
      user_roles: [
        { id: 'u1', user_id: USUARIO_ID, workspace_id: WORKSPACE_ID, role_key: 'workspace_admin' },
      ],
      ...opcoes.tabelas,
    },
    chamadas: [],
  };

  const responder = (route: Route, corpo: unknown, status = 200, extra = {}) =>
    route.fulfill({
      status,
      headers: { ...CORS, 'content-type': 'application/json', ...extra },
      body: JSON.stringify(corpo),
    });

  // O tour de boas-vindas abre um diálogo por cima de qualquer tela na primeira visita.
  await page.addInitScript(() => {
    localStorage.setItem(
      'nexus-ui-preferences',
      JSON.stringify({ state: { onboardingComplete: true }, version: 0 }),
    );
  });
  await page.routeWebSocket(/\/realtime\/v1\//, () => {});

  await page.route(/\/(auth|rest|functions|storage)\/v1\//, async (route) => {
    const req = route.request();
    const metodo = req.method();
    if (metodo === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });

    const url = new URL(req.url());
    const [, servico, , ...resto] = url.pathname.split('/');
    const corpo = (): Linha => {
      try {
        return (req.postDataJSON() ?? {}) as Linha;
      } catch {
        return {};
      }
    };

    if (servico === 'auth') {
      if (resto[0] === 'token') return responder(route, sessaoSimulada());
      if (resto[0] === 'user') return responder(route, sessaoSimulada().user);
      return responder(route, {});
    }

    if (servico === 'functions') {
      const funcao = resto[0];
      const dados = corpo();
      backend.chamadas.push({ funcao, corpo: dados });
      return responder(route, opcoes.funcoes?.[funcao]?.(dados, backend) ?? {});
    }

    if (servico !== 'rest') return responder(route, {});

    if (resto[0] === 'rpc') {
      const rpc: Record<string, unknown> = {
        check_auth_security: { allowed: true },
        get_my_2fa_status: [{ enabled: false }],
        is_mfa_valid_for_role: true,
      };
      return responder(route, rpc[resto[1]] ?? null);
    }

    const tabela = resto[0];
    const linhas = (backend.tabelas[tabela] ??= []);
    const alvo = filtrar(linhas, url.searchParams);
    let resultado: Linha[];
    if (metodo === 'POST') {
      const enviado = corpo() as Linha | Linha[];
      const agora = new Date().toISOString();
      resultado = (Array.isArray(enviado) ? enviado : [enviado]).map((l) => ({
        id: randomUUID(),
        created_at: agora,
        updated_at: agora,
        ...l,
      }));
      linhas.push(...resultado);
    } else if (metodo === 'PATCH') {
      const mudanca = corpo();
      alvo.forEach((l) => Object.assign(l, mudanca));
      resultado = alvo;
    } else if (metodo === 'DELETE') {
      backend.tabelas[tabela] = linhas.filter((l) => !alvo.includes(l));
      resultado = alvo;
    } else {
      resultado = alvo;
    }

    const extra = { 'content-range': `0-${Math.max(resultado.length - 1, 0)}/${resultado.length}` };
    if (metodo === 'HEAD') return route.fulfill({ status: 200, headers: { ...CORS, ...extra } });
    // `.single()`/`.maybeSingle()` em escrita pedem o objeto, não a lista.
    if (req.headers().accept?.includes('vnd.pgrst.object')) {
      return resultado.length === 1
        ? responder(route, resultado[0], metodo === 'POST' ? 201 : 200)
        : responder(route, { code: 'PGRST116', details: 'Results contain 0 rows' }, 406);
    }
    return responder(route, resultado, metodo === 'POST' ? 201 : 200, extra);
  });

  return backend;
}

/** Entra pela tela de login, como o usuário. */
export async function entrar(page: Page): Promise<void> {
  await page.goto('/auth');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.locator('input[type="password"]').fill('Senha-E2E-123');
  await page.getByRole('button', { name: /^entrar/i }).click();
  await expect(page).not.toHaveURL(/\/auth/);
}
