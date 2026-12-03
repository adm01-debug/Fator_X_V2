import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 100 do `docs/qa/04-PLANO.md` (achado RBAC-04).
 *
 * `useRBAC.ts` escolhia o workspace com `.limit(1)` SEM `order()`, e esse workspace
 * decide o conjunto de permissões que libera as rotas guardadas. O Postgres não
 * garante ordem em `SELECT … LIMIT 1`: a mesma pessoa, participando de mais de um
 * workspace, podia ver telas diferentes a cada carregamento da página.
 *
 * Este teste exercita a função de verdade (com o client do Supabase trocado por um
 * gravador de chamadas) e, além disso, trava que o `useRBAC` não voltou a consultar
 * a tabela por conta própria.
 */
const chamadas: Array<{ metodo: string; args: unknown[] }> = [];
let resposta: { data: unknown; error: unknown } = {
  data: { workspace_id: 'ws-1' },
  error: null,
};

vi.mock('@/integrations/supabase/externalClient', () => {
  const encadeado: Record<string, unknown> = {};
  for (const metodo of ['from', 'select', 'eq', 'order', 'limit']) {
    encadeado[metodo] = (...args: unknown[]) => {
      chamadas.push({ metodo, args });
      return encadeado;
    };
  }
  encadeado.maybeSingle = () => {
    chamadas.push({ metodo: 'maybeSingle', args: [] });
    return Promise.resolve(resposta);
  };
  return { supabaseExternal: encadeado };
});

const { resolveWorkspaceId } = await import('@/hooks/useCurrentWorkspace');

function lerFonte(caminho: string): string {
  return readFileSync(resolve(process.cwd(), caminho), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
}

describe('resolveWorkspaceId — escolha determinística de workspace', () => {
  beforeEach(() => {
    chamadas.length = 0;
    resposta = { data: { workspace_id: 'ws-1' }, error: null };
  });

  it('ordena por invited_at e depois por id, antes do limit', async () => {
    await resolveWorkspaceId('user-1');
    const ordens = chamadas.filter((c) => c.metodo === 'order');
    expect(ordens, 'a consulta voltou a escolher workspace sem order()').toHaveLength(2);
    expect(ordens[0].args[0]).toBe('invited_at');
    expect(ordens[0].args[1]).toEqual({ ascending: true, nullsFirst: true });
    // `id` é o único desempate garantido: invited_at e created_at são anuláveis.
    expect(ordens[1].args[0]).toBe('id');
    expect(ordens[1].args[1]).toEqual({ ascending: true });

    const indices = chamadas.map((c) => c.metodo);
    expect(indices.indexOf('order')).toBeLessThan(indices.indexOf('limit'));
    expect(indices.indexOf('limit')).toBeLessThan(indices.indexOf('maybeSingle'));
  });

  it('consulta a tabela certa, filtrando pelo usuário', async () => {
    await resolveWorkspaceId('user-42');
    expect(chamadas[0]).toEqual({ metodo: 'from', args: ['workspace_members'] });
    const eq = chamadas.find((c) => c.metodo === 'eq');
    expect(eq?.args).toEqual(['user_id', 'user-42']);
  });

  it('devolve null quando o usuário não tem filiação', async () => {
    resposta = { data: null, error: null };
    await expect(resolveWorkspaceId('user-sem-ws')).resolves.toBeNull();
  });

  it('propaga o erro do banco em vez de engolir', async () => {
    resposta = { data: null, error: { message: 'permission denied' } };
    // Engolir aqui devolveria "usuário sem workspace" para uma falha de leitura,
    // e o RBAC trataria falha de rede como ausência de permissão.
    await expect(resolveWorkspaceId('user-1')).rejects.toBeTruthy();
  });
});

describe('useRBAC não tem mais resolvedor próprio', () => {
  it('não consulta workspace_members direto', () => {
    const src = lerFonte('src/hooks/useRBAC.ts');
    expect(src, 'useRBAC voltou a resolver workspace por conta própria').not.toMatch(
      /from\(\s*'workspace_members'/,
    );
    expect(src).toMatch(/resolveWorkspaceId\(/);
  });

  it('o resolvedor canônico é exportado do arquivo que 17 outros já consomem', () => {
    const src = lerFonte('src/hooks/useCurrentWorkspace.ts');
    expect(src).toMatch(/export async function resolveWorkspaceId/);
    // O hook tem de usar a mesma função — dois caminhos divergiriam de novo.
    expect(src).toMatch(/await resolveWorkspaceId\(/);
  });
});
