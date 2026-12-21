/**
 * Etapa 044 do `docs/qa/04-PLANO.md` (COST-01).
 *
 * `skill-describe-llm` chamava o provedor direto (`:303`) sem conferir o
 * orçamento do workspace — a mais simples das sete chamadas pagas sem teto.
 * A etapa 043 resolveu a gêmea (`skill-classify-llm`) com `check_budget` local;
 * o gateway não serve aqui porque não repassa `tools`/`tool_choice`.
 *
 * O plano alerta para **todo** ponto de gasto: `aiModel(MODEL)` aparece três
 * vezes no arquivo. Só um é chamada paga — os outros dois montam o nome do
 * modelo na resposta JSON. O guard trava essa leitura para que uma chamada nova
 * não passe despercebida.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const fonte = readFileSync(
  resolve(process.cwd(), 'supabase/functions/skill-describe-llm/index.ts'),
  'utf-8',
)
  // O próprio comentário da correção cita `aiModel(MODEL)`; contar sem tirar
  // comentário daria 4 e esconderia uma chamada real.
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '');

function posicao(agulha: string): number {
  const i = fonte.indexOf(agulha);
  expect(i, `não encontrado: ${agulha}`).toBeGreaterThan(-1);
  return i;
}

describe('skill-describe-llm — orçamento antes da chamada paga', () => {
  it('confere o orçamento do workspace com check_budget', () => {
    expect(fonte).toMatch(/\.rpc\('check_budget',\s*\{\s*p_workspace_id:\s*workspaceId/);
  });

  it('recusa com 402 quando o orçamento está estourado', () => {
    expect(fonte).toMatch(/orcamento\.configured\s*&&\s*!orcamento\.allowed/);
    expect(fonte).toMatch(/402/);
  });

  it('a conferência vem antes da chamada paga', () => {
    expect(posicao("rpc('check_budget'")).toBeLessThan(
      posicao('fetchWithTimeout(AI_CHAT_COMPLETIONS_URL'),
    );
  });

  it('existe uma única chamada ao provedor', () => {
    const chamadas = fonte.match(/fetchWithTimeout\(\s*AI_CHAT_COMPLETIONS_URL/g) ?? [];
    expect(chamadas).toHaveLength(1);
  });

  it('as demais ocorrências de aiModel são só o nome do modelo na resposta', () => {
    // Cada `aiModel(MODEL)` fora da chamada paga precisa estar dentro de um
    // objeto de resposta (`model:`) ou na gravação de consumo (etapa 126), não
    // de um corpo de requisição.
    const ocorrencias = [...fonte.matchAll(/aiModel\(MODEL\)/g)];
    // A chamada paga usa `AI_CHAT_DEFAULTS`; sobram duas respostas e a gravação de consumo.
    expect(ocorrencias).toHaveLength(3);
    const semCorpo = fonte
      .replace(/model:\s*aiModel\(MODEL\)\s*,/g, '')
      .replace(/registrarConsumoLlm\([^)]*\)*[\s\S]*?\);/g, '');
    expect(semCorpo.match(/aiModel\(MODEL\)/g), 'apareceu um aiModel fora de `model:`').toBeNull();
  });
});
