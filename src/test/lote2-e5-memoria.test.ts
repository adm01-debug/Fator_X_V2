/**
 * Memória: atualizar/apagar não anuncia sucesso sem linha (MT-3), a compactação arquiva em vez de
 * apagar e só depois do resumo gravado (P18), regra procedural entra (N9) e forget_all exige papel (MM-5).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carregar,
  carregarEdge,
  estado,
  gravado,
  interceptarFetch,
  json,
  limparEstado,
  pedido,
  type Linha,
} from './lote2-e2-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e2-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e2-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e2-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.168.0/encoding/base64.ts', async () => (await import('./lote2-e2-suporte')).modBase64); // prettier-ignore
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e2-suporte')).modTelemetria); // prettier-ignore
// Cota por minuto não é o assunto destes testes.
vi.mock('../../supabase/functions/_shared/rate-limiter.ts', async (original) => ({
  ...(await original<object>()),
  checkRateLimit: () => ({ allowed: true, remaining: 1, resetMs: 0 }),
}));

const WS = '22222222-2222-4222-8222-222222222222';
const EU = '44444444-4444-4444-8444-444444444444';
const eu = `Bearer usuario:${EU}`;
const MEM = '55555555-5555-4555-8555-555555555555';

const memoria = (id: string, resto: Linha = {}): Linha => ({
  id,
  workspace_id: WS,
  user_id: EU,
  agent_id: null,
  memory_type: 'episodic',
  source: 'Manual',
  content: `conteúdo ${id}`,
  ...resto,
});
const ferramenta = async (tool: string, params: Linha) => {
  const edge = await carregarEdge('memory-tools');
  const r = await edge(pedido({ tool, params }, eu));
  return { status: r.status, corpo: (await r.json()) as Linha };
};

beforeEach(() => {
  limparEstado();
  estado.tabelas = {
    workspace_members: [{ id: 'm1', user_id: EU, workspace_id: WS }],
    agent_memories: [memoria(MEM)],
  };
  interceptarFetch(() => json({ content: '1. O cliente prefere caneca branca' }));
});

describe('memory-tools', () => {
  it.each([
    ['memory_update', { new_content: 'x' }],
    ['memory_forget', {}],
  ])('%s em memória que não existe responde 404', async (tool, params) => {
    const outra = '66666666-6666-4666-8666-666666666666';
    expect((await ferramenta(tool, { memory_id: outra, ...params })).status).toBe(404);
    expect((await ferramenta(tool, { memory_id: MEM, ...params })).status).toBe(200);
  });

  it('erro do banco não vira "memória removida"', async () => {
    estado.erros['agent_memories:delete'] = { message: 'row-level security' };
    expect((await ferramenta('memory_forget', { memory_id: MEM })).status).toBe(500);
  });

  it('aceita memória procedural', async () => {
    const r = await ferramenta('memory_save', { content: 'regra', memory_type: 'procedural' });
    expect(r.status).toBe(200);
    expect(gravado('agent_memories')[0]).toMatchObject({ memory_type: 'procedural', user_id: EU });
  });

  describe('compactação', () => {
    const cinco = () => {
      estado.tabelas.agent_memories = ['a', 'b', 'c', 'd', 'e'].map((id) => memoria(id));
    };

    it('grava o resumo e arquiva as originais, sem apagar nenhuma', async () => {
      cinco();
      const { corpo } = await ferramenta('memory_compact', { memory_type: 'episodic' });
      expect(corpo).toMatchObject({ success: true, compacted: 5 });
      expect(gravado('agent_memories')[0]).toMatchObject({ memory_type: 'semantic', user_id: EU });
      const originais = estado.tabelas.agent_memories.filter((m) => String(m.id).length === 1);
      expect(originais).toHaveLength(5);
      expect(originais.every((m) => m.tier === 'archive' && m.expires_at)).toBe(true);
    });

    it('resumo que o gateway recusou não mexe em nada', async () => {
      cinco();
      interceptarFetch(() => json({ error: 'orçamento esgotado' }, 402));
      expect((await ferramenta('memory_compact', {})).status).toBe(502);
      expect(estado.gravacoes).toEqual([]);
    });

    it('resumo que o banco recusou não arquiva as originais', async () => {
      cinco();
      estado.erros['agent_memories:insert'] = { message: 'row-level security' };
      expect((await ferramenta('memory_compact', {})).status).toBe(500);
      expect(gravado('agent_memories', 'update')).toEqual([]);
    });
  });
});

describe('memory-manager', () => {
  const gerir = async (corpo: Linha) =>
    (await carregarEdge('memory-manager'))(pedido(corpo, eu)).then((r) => r.status);

  it('apagar tudo exige administrador, conferido com a sessão da pessoa', async () => {
    const chaves: string[] = [];
    let admin = false;
    estado.rpc.is_workspace_admin = (_a, chave) => {
      chaves.push(chave);
      return { data: admin, error: null };
    };
    expect(await gerir({ action: 'forget_all' })).toBe(403);
    admin = true;
    expect(await gerir({ action: 'forget_all' })).toBe(200);
    expect(chaves).toEqual([`usuario:${EU}`, `usuario:${EU}`]);
  });

  it('memória de sessão ou de agente sem dizer qual é recusada', async () => {
    expect(await gerir({ action: 'add', content: 'x', scope: 'session' })).toBe(400);
    expect(await gerir({ action: 'add', content: 'x', scope: 'agent', scope_id: 'nome' })).toBe(
      400,
    );
    expect(await gerir({ action: 'add', content: 'x', scope: 'agent', scope_id: MEM })).toBe(200);
    expect(gravado('agent_memories')[0]).toMatchObject({ agent_id: MEM, user_id: EU });
  });
});

describe('memória como ferramenta do agente', () => {
  it('salva e busca em nome do agente, e a recusa da edge vira falha da ferramenta', async () => {
    const { ferramentasDeMemoria } = await carregar('smolagent-runtime/memoria.ts');
    const pedidos: Linha[] = [];
    let resposta = json({
      memory_id: 'm9',
      memories: [{ content: 'a', memory_type: 'team', id: 1 }],
    });
    const [salvar, buscar] = ferramentasDeMemoria('ag1', async (nome: string, corpo: Linha) => {
      pedidos.push({ nome, ...corpo });
      return resposta.clone();
    });
    expect(await salvar.execute({ content: 'prefere azul' })).toContain('m9');
    expect(await buscar.execute({ query: 'azul' })).toBe('[{"content":"a","memory_type":"team"}]');
    expect(pedidos).toMatchObject([
      { nome: 'memory-tools', tool: 'memory_save', agent_id: 'ag1', params: { memory_type: 'semantic' } }, // prettier-ignore
      { nome: 'memory-tools', tool: 'memory_search', agent_id: 'ag1' },
    ]);
    resposta = json({ error: 'Validation failed' }, 400);
    await expect(salvar.execute({ content: '' })).rejects.toThrow('Validation failed');
  });
});
