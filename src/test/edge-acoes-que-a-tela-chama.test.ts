/**
 * Toda `action` que uma tela manda para uma edge precisa existir na edge.
 *
 * As abas Sync, Query e Identity do DataHub chamaram por semanas cinco ações que só existiam numa
 * PR parada: a tela abria vazia e o botão devolvia 400, sem nenhum teste acusar.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const EDGES = 'supabase/functions';

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) return arquivos(caminho);
    return /\.tsx?$/.test(nome) && !/test/.test(caminho) ? [caminho] : [];
  });
}

const codigoDaEdge = new Map(
  readdirSync(EDGES)
    .filter((nome) => !nome.startsWith('_') && statSync(join(EDGES, nome)).isDirectory())
    .map((nome) => [
      nome,
      arquivos(join(EDGES, nome))
        .map((f) => readFileSync(f, 'utf8'))
        .join('\n'),
    ]),
);

function acoesChamadas(): Array<{ arquivo: string; edge: string; acao: string }> {
  const chamada = /functions\.invoke(?:<[^>]*>)?\(\s*['"]([a-z][a-z0-9-]+)['"]/g;
  return arquivos('src').flatMap((arquivo) => {
    const codigo = readFileSync(arquivo, 'utf8');
    return [...codigo.matchAll(chamada)].flatMap((m) => {
      const depois = codigo.slice(m.index + m[0].length, m.index + m[0].length + 400);
      const corpo = depois.split(/functions\.invoke/)[0];
      const acao = corpo.match(/\baction:\s*['"]([a-zA-Z_-]+)['"]/)?.[1];
      return acao ? [{ arquivo, edge: m[1], acao }] : [];
    });
  });
}

describe('ação enviada pela tela existe na edge', () => {
  const chamadas = acoesChamadas();

  it('encontra as chamadas (o teste não passa por estar vazio)', () => {
    expect(chamadas.length).toBeGreaterThan(20);
    expect(chamadas.some((c) => c.edge === 'datahub-query' && c.acao === 'sync_status')).toBe(true);
  });

  it('nenhuma tela chama ação que a edge não trata', () => {
    const orfas = chamadas.filter(({ edge, acao }) => {
      const codigo = codigoDaEdge.get(edge);
      return !codigo || !new RegExp(`['"]${acao}['"]`).test(codigo);
    });
    expect(orfas).toEqual([]);
  });
});
