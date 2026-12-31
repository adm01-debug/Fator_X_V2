/**
 * llm-gateway: trava degradada barra a resposta (etapa 030, corrigida pela D242).
 *
 * O passo antigo pedia barrar e o código só avisava em `guardrails_degraded`: sem
 * HF_API_TOKEN, injeção, PII ML, guardrail agêntico e toxicidade da saída ficavam fora
 * e o texto passava igual ao de um texto limpo.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const FONTE = readFileSync(
  join(process.cwd(), 'supabase/functions/llm-gateway/index.ts'),
  'utf8',
).replace(/^\s*\/\/.*$/gm, '');

describe('llm-gateway: trava degradada', () => {
  it('barra por padrão e só abre com falha explícita', () => {
    expect(FONTE).toMatch(/GUARDRAILS_FAIL_OPEN'\) === 'true'[\s\S]{0,40}?return null;/);
    expect(FONTE).toMatch(/if \(degradados\.length === 0\) return null;/);
    expect(FONTE).toMatch(/return degradados;/);
  });

  it('a recusa acontece antes da chamada paga ao provedor', () => {
    const barreira = FONTE.indexOf("error: 'guardrails_unavailable'");
    const provedor = FONTE.indexOf('await callWithFallback(chain, callParams');
    expect(barreira).toBeGreaterThan(-1);
    expect(barreira).toBeLessThan(provedor);
  });

  it('recusa com 503 e diz quais travas estão fora do ar', () => {
    expect(FONTE).toMatch(/travas_fora_do_ar: travadas/);
    expect(FONTE).toMatch(/status: 503/);
  });

  it('o ensaio do dono passa com modo diagnostico', () => {
    expect(FONTE).toMatch(/modo\?: string \}\)\.modo === 'diagnostico'/);
  });
});
