import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * D1-C04 do `docs/garimpo/PLANEJADO.csv`: "Marcar como lidas" no sino só
 * mudava o estado em memória. O alerta do banco voltava como não lido no
 * próximo carregamento e o contador reacendia sozinho.
 */
function criarCliente(linhas: () => Array<Record<string, unknown>>) {
  const cliente = {
    from: () => cliente,
    update: (payload: Record<string, unknown>) => {
      cliente.payload = payload;
      return cliente;
    },
    in: (coluna: string, ids: string[]) => {
      cliente.ultimoFiltro = { coluna, ids };
      return cliente;
    },
    is: (coluna: string, valor: unknown) => {
      cliente.ultimoFiltro!.coluna += ' ' + coluna + '=' + String(valor);
      return Promise.resolve({ error: cliente.erro });
    },
    select: () => cliente,
    order: () => cliente,
    limit: () => Promise.resolve({ data: linhas(), error: null }),
    eq: () => cliente,
    erro: null as { message: string } | null,
    payload: {} as Record<string, unknown>,
    ultimoFiltro: null as { coluna: string; ids: string[] } | null,
  };
  return cliente;
}

const fonte = { linhas: [] as Array<Record<string, unknown>> };
const cliente = criarCliente(() => fonte.linhas);
vi.mock('@/integrations/supabase/externalClient', () => ({ supabaseExternal: cliente }));

const { marcarAlertasComoLidos } = await import('@/services/notifications/marcarLidas');

beforeEach(() => {
  cliente.ultimoFiltro = null;
  cliente.payload = {};
});

describe('marcarAlertasComoLidos', () => {
  it('grava acknowledged_at nos traces exibidos', async () => {
    const resultado = await marcarAlertasComoLidos(['tr-1', 'tr-2', 'alert-x']);
    expect(resultado).toBeNull();
    expect(cliente.ultimoFiltro).toEqual({
      coluna: 'id acknowledged_at=null',
      ids: ['tr-1', 'tr-2'],
    });
    expect(typeof cliente.payload.acknowledged_at).toBe('string');
    expect(new Date(cliente.payload.acknowledged_at as string).getTime()).not.toBeNaN();
  });

  it('devolve a mensagem de erro em vez de fingir que marcou', async () => {
    cliente.erro = { message: 'permission denied' };
    const resultado = await marcarAlertasComoLidos(['tr-1']);
    expect(resultado).toBe('permission denied');
    cliente.erro = null;
  });

  it('a migration que cria acknowledged_at existe e é declarativa', () => {
    const sql = readFileSync(
      resolve(__dirname, '../../supabase/migrations/20261229092000_agent_traces_acknowledged_at.sql'),
      'utf8',
    );
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS acknowledged_at timestamptz/);
    expect(sql).not.toMatch(/DROP TABLE/i);
  });
});