import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = process.cwd();
const SHARED = readFileSync(join(RAIZ, 'supabase/functions/_shared/ai-provider.ts'), 'utf8');

/** Edges que chamam o provedor de IA direto (não pelo llm-gateway) e têm workspace em mãos. */
const INSTRUMENTADAS = [
  'crm-enrich',
  'skill-classify-llm',
  'skill-describe-llm',
  'visual-search',
  'voice-transcribe',
  'voice-synthesize',
  'image-analysis',
  'rag-embed-v2',
];

function fonte(edge: string): string {
  return readFileSync(join(RAIZ, 'supabase/functions', edge, 'index.ts'), 'utf8');
}

describe('gravação de consumo no caminho do ai-provider (etapa 126)', () => {
  it('o módulo compartilhado expõe a gravação', () => {
    expect(SHARED).toContain('export async function registrarConsumoLlm');
  });

  it.each(INSTRUMENTADAS)('%s grava o consumo da chamada paga', (edge) => {
    const src = fonte(edge);
    expect(src).toContain('registrarConsumoLlm(');
    // O consumo vem da própria resposta da API, não de estimativa por tamanho de texto.
    expect(src).toMatch(/\.usage/);
  });

  it.each(INSTRUMENTADAS)('%s passa o workspace ao registro', (edge) => {
    // Sem workspace o relatório por inquilino não existe; o registro é no-op.
    // Aceita chave curta (`workspaceId: workspaceId`) e forma abreviada (`workspaceId,`).
    expect(fonte(edge)).toMatch(/workspaceId:\s*[a-zA-Z_]|\{\s*[^}]*\bworkspaceId\s*,/);
  });

  it('não grava quando falta workspace ou usage', () => {
    // Guardado no módulo: um edge que esqueça o contexto gravaria lixo sem chave de RLS.
    expect(SHARED).toContain('if (!ctx.workspaceId || !usage) return;');
  });

  it('custo desconhecido vira null, não zero', () => {
    expect(SHARED).toContain('cost_usd: aiCostUsd(model, promptTokens, completionTokens)');
  });
});
