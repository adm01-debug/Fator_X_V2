/**
 * llm-gateway: cache de resposta e idempotência (etapas 032 e 056 do plano de IA).
 *
 * O portão de modelo é o único lugar que cobra do provedor. Sem isso, o mesmo pedido
 * reenviado por retry do cliente virava duas cobranças.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const FONTE = readFileSync(
  join(process.cwd(), 'supabase/functions/llm-gateway/index.ts'),
  'utf8',
).replace(/\/\/.*$/gm, '');

describe('llm-gateway: cache e idempotência', () => {
  it('lê a resposta guardada antes de chamar o provedor', () => {
    const consulta = FONTE.indexOf(".from('idempotency_keys')");
    const provedor = FONTE.indexOf('await callWithFallback(chain, callParams');
    expect(consulta).toBeGreaterThan(-1);
    expect(provedor).toBeGreaterThan(-1);
    expect(consulta).toBeLessThan(provedor);
  });

  it('devolve a resposta guardada com custo zero e marca de cache', () => {
    expect(FONTE).toMatch(/'x-llm-cache': idempotencyKey \? 'IDEMPOTENT' : 'HIT'/);
    expect(FONTE).toMatch(/cached: true,[\s\S]{0,60}cost_usd: 0/);
  });

  it('grava a resposta depois de cobrada, sem derrubar a resposta em caso de falha', () => {
    expect(FONTE).toMatch(
      /await saveIdempotency\(chaveCache, 200, corpoResposta, supabase\)/,
    );
    expect(FONTE).toMatch(/cache save failed/);
  });

  it('nunca cacheia streaming nem pedido que pediu para não cachear', () => {
    expect(FONTE).toMatch(/if \(!stream\) \{/);
    expect(FONTE).toMatch(/if \(pediuCache === false\) return false;/);
  });

  it('pula o cache quando a resposta deve variar (temperatura alta, histórico, ferramenta)', () => {
    expect(FONTE).toMatch(/if \(temperatura > 0\.3\) return false;/);
    expect(FONTE).toMatch(/m\.role === 'assistant' \|\| m\.role === 'tool'/);
  });

  it('separa o cache por usuário (idempotência) e por workspace (conteúdo)', () => {
    expect(FONTE).toMatch(/`idem:\$\{user\.id\}`/);
    expect(FONTE).toMatch(/`ws:\$\{workspaceId\}`/);
  });
});
