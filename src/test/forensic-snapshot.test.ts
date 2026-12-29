import { describe, expect, it, vi } from 'vitest';
import {
  abrirRetrato,
  canonicalizar,
  HASH_INICIAL,
  verificarCadeia,
  type BancoDoRetrato,
  type RetratoGravado,
} from '../../supabase/functions/_shared/forensicSnapshot';

type Linha = RetratoGravado & Record<string, unknown>;

/** Como o `jsonb`: aceita só JSON válido e devolve as chaves em outra ordem. */
function jsonb(valor: unknown): unknown {
  if (JSON.stringify(valor)?.includes('\\u0000')) throw new Error('unsupported Unicode escape');
  if (Array.isArray(valor)) return valor.map(jsonb);
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(
      Object.entries(valor)
        .reverse()
        .map(([k, v]) => [k, jsonb(v)]),
    );
  }
  return valor;
}

function bancoFalso(opcoes: { falhaAoGravar?: () => boolean; falhaAoLer?: boolean } = {}) {
  const linhas: Linha[] = [];
  const banco: BancoDoRetrato = {
    from: () => ({
      select: () => ({
        limit: async () => ({ data: null, error: { message: 'mock: sem execucao' } }),
        eq: (_c: string, execucao: string) => ({
          limit: async () => ({ data: null, error: { message: 'mock: use order' } }),
          order: () => ({
            limit: async (n: number) =>
              opcoes.falhaAoLer
                ? { data: null, error: { message: 'sem conexão' } }
                : {
                    data: linhas
                      .filter((l) => l.execution_id === execucao)
                      .sort((a, b) => b.step_index - a.step_index)
                      .slice(0, n),
                    error: null,
                  },
          }),
        }),
      }),
      insert: async (linha: Linha) => {
        if (opcoes.falhaAoGravar?.()) return { error: { message: 'recusado' } };
        linhas.push(jsonb(linha) as Linha);
        return { error: null };
      },
    }),
  };
  return { banco, linhas };
}

const contexto = (banco: BancoDoRetrato, limpar: (v: unknown) => unknown = (v) => v) => ({
  banco,
  executionId: 'run-1',
  workspaceId: 'ws-1',
  limpar,
});

const AGENTE = '7f9c2ba4-e88f-4c3e-9b1d-2f6a5d0c1e34';

const decisao = (n: number) => ({
  tipo: 'llm_inference',
  motivo: `passo ${n}`,
  antes: { entrada: `e${n}`, nivel: { b: n, a: [1, { z: 1, y: 2 }] } },
  depois: { saida: `s${n}` },
});

describe('retrato forense', () => {
  it('grava um passo por decisão, encadeado a partir de genesis', async () => {
    const { banco, linhas } = bancoFalso();
    const registrar = abrirRetrato(contexto(banco));
    await registrar({ ...decisao(0), agentId: AGENTE });
    await registrar({ ...decisao(1), agentId: 'rascunho-1' });

    expect(linhas.map((l) => l.step_index)).toEqual([0, 1]);
    expect(linhas[0].previous_hash).toBe(HASH_INICIAL);
    expect(linhas[1].previous_hash).toBe(linhas[0].chain_hash);
    expect(linhas[0]).toMatchObject({
      workspace_id: 'ws-1',
      execution_id: 'run-1',
      agent_id: AGENTE,
    });
    expect(linhas[1].agent_id).toBeNull();
    expect(await verificarCadeia(linhas)).toEqual({ integra: true, quebradaEm: null });
  });

  it('acusa alteração em campo aninhado, que a serialização antiga deixava passar', async () => {
    const { banco, linhas } = bancoFalso();
    const registrar = abrirRetrato(contexto(banco));
    for (const n of [0, 1, 2]) await registrar(decisao(n));

    const alterada = structuredClone(linhas);
    (alterada[1].state_before as { nivel: { b: number } }).nivel.b = 99;
    expect(await verificarCadeia(alterada)).toEqual({ integra: false, quebradaEm: 1 });
  });

  it('acusa linha removida do começo, do meio e motivo trocado', async () => {
    const { banco, linhas } = bancoFalso();
    const registrar = abrirRetrato(contexto(banco));
    for (const n of [0, 1, 2]) await registrar(decisao(n));

    expect(await verificarCadeia(linhas.slice(1))).toEqual({ integra: false, quebradaEm: 1 });
    expect(await verificarCadeia([linhas[0], linhas[2]])).toEqual({
      integra: false,
      quebradaEm: 2,
    });
    const motivo = structuredClone(linhas);
    motivo[2].decision_rationale = 'outro';
    expect(await verificarCadeia(motivo)).toEqual({ integra: false, quebradaEm: 2 });
  });

  it('execução retomada continua a cadeia da parte anterior', async () => {
    const { banco, linhas } = bancoFalso();
    await abrirRetrato(contexto(banco))(decisao(0));
    await abrirRetrato(contexto(banco))(decisao(1));

    expect(linhas.map((l) => l.step_index)).toEqual([0, 1]);
    expect((await verificarCadeia(linhas)).integra).toBe(true);
  });

  it('limpa antes do hash: o que o banco guarda e o que o hash prova são a mesma coisa', async () => {
    const { banco, linhas } = bancoFalso();
    const limpar = (v: unknown) => JSON.parse(JSON.stringify(v).replace(/segredo/g, '***'));
    await abrirRetrato(contexto(banco, limpar))({
      ...decisao(0),
      motivo: 'usou segredo',
      depois: { chave: 'segredo' },
      metadata: { cabecalho: 'segredo' },
    });

    expect(JSON.stringify(linhas)).not.toContain('segredo');
    expect((await verificarCadeia(linhas)).integra).toBe(true);
  });

  it('texto que o jsonb recusa e texto longo são gravados e continuam verificáveis', async () => {
    const { banco, linhas } = bancoFalso();
    await abrirRetrato(contexto(banco))({
      ...decisao(0),
      antes: { nulo: 'a\u0000b', solto: 'x\uD83D', data: new Date(0), nada: undefined },
      depois: `${'x'.repeat(3_999)}😀fim`,
    });

    expect(linhas).toHaveLength(1);
    expect(linhas[0].state_before).toEqual({
      nulo: 'ab',
      solto: 'x',
      data: '1970-01-01T00:00:00.000Z',
    });
    expect(String(linhas[0].state_after)).toMatch(/^x{3999}… \[\d+ caracteres\]$/);
    expect((await verificarCadeia(linhas)).integra).toBe(true);
  });

  it('falha de gravação ou de leitura vai para o log e não interrompe a execução', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    let falhar = true;
    const { banco, linhas } = bancoFalso({ falhaAoGravar: () => falhar });
    const registrar = abrirRetrato(contexto(banco));
    await expect(registrar(decisao(0))).resolves.toBeUndefined();
    falhar = false;
    await registrar(decisao(1));

    expect(linhas.map((l) => l.step_index)).toEqual([0]);
    expect((await verificarCadeia(linhas)).integra).toBe(true);

    const semLeitura = bancoFalso({ falhaAoLer: true });
    await expect(abrirRetrato(contexto(semLeitura.banco))(decisao(0))).resolves.toBeUndefined();
    expect(semLeitura.linhas).toHaveLength(0);
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it('estado circular não derruba quem chamou', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { banco } = bancoFalso();
    const circular: Record<string, unknown> = {};
    circular.eu = circular;
    await expect(
      abrirRetrato(contexto(banco))({ ...decisao(0), antes: circular }),
    ).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it('canonicalizar ignora a ordem das chaves em qualquer nível', () => {
    expect(canonicalizar({ b: { d: 1, c: 2 }, a: [3, { f: 1, e: 2 }] })).toBe(
      canonicalizar({ a: [3, { e: 2, f: 1 }], b: { c: 2, d: 1 } }),
    );
    expect(canonicalizar([1, 2])).not.toBe(canonicalizar([2, 1]));
  });
});
