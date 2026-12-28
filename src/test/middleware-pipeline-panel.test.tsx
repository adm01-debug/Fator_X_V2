/**
 * Etapa 188 do `docs/qa/04-PLANO.md` (item D-08 do inventário de regras).
 *
 * O ANTES, medido na `main`: o cabeçalho dizia "Wires middlewarePipelineService
 * into MonitoringPage" e o arquivo não importava o service; o estado inicial era
 * `new Set(['logging','token_counter','cost_tracker'])` e `cost_tracker` não
 * existia no catálogo — o badge mostrava "3 ativo(s)" com 2 interruptores
 * ligados; o texto prometia que "todas as requisições LLM" passavam pelo painel.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const fonte = () =>
  readFileSync(
    resolve(process.cwd(), 'src/components/monitoring/MiddlewarePipelinePanel.tsx'),
    'utf8',
  );

describe('MiddlewarePipelinePanel (etapa 188)', () => {
  it('todo id ligado no estado inicial existe no catalogo', () => {
    const src = fonte();
    const catalogo = src.slice(src.indexOf('AVAILABLE_MIDDLEWARES = ['), src.indexOf('];'));
    const idsCatalogo = [...catalogo.matchAll(/id:\s*'([a-z_]+)'/g)].map((m) => m[1]);
    expect(idsCatalogo.length).toBeGreaterThan(0);

    const inicio = src.indexOf('new Set([');
    const estado = src.slice(inicio, src.indexOf('])', inicio));
    const idsLigados = [...estado.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);

    // `cost_tracker` ficava no estado e nao no catalogo: badge 3 com 2 switches.
    expect(idsLigados, 'o estado inicial liga middleware que nao existe no catalogo').toHaveLength(
      idsLigados.filter((id) => idsCatalogo.includes(id)).length,
    );
    expect(idsLigados).not.toContain('cost_tracker');
  });

  it('a UI nao afirma que o trafego LLM passa pelo painel', () => {
    const src = fonte();
    expect(src, 'voltou a prometer que as requisicoes passam pelo painel').not.toMatch(
      /processam todas as requisi[cç][oõ]es LLM/,
    );
    expect(src, 'o painel perdeu o aviso de que e simulado').toContain('simulado');
  });

  it('o cabecalho nao afirma ligacao com o service', () => {
    const src = fonte().slice(0, fonte().indexOf('*/'));
    expect(src, 'cabecalho voltou a afirmar ligacao inexistente').not.toMatch(
      /Wires middlewarePipelineService/,
    );
  });
});
