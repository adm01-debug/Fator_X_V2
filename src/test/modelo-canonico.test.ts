import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { modeloCanonico } from '@/lib/llmModel';
import { AGENT_TEMPLATES } from '@/data/agentTemplates';
import { LLMModel } from '@/types/agentTypes';

/** Ids que o seletor de verdade oferece (`MODELS` do BrainModule não é exportado). */
const catalogoDoSeletor: string[] = (() => {
  const fonte = readFileSync(
    resolve(process.cwd(), 'src/components/agent-builder/modules/BrainModule.tsx'),
    'utf8',
  );
  const bloco = fonte.match(/const MODELS = \[([\s\S]*?)\n\];/)?.[1] ?? '';
  return [...bloco.matchAll(/^ {4}id: '([^']+)'/gm)].map((m) => m[1]);
})();

describe('modeloCanonico', () => {
  it('o catálogo saiu do seletor real, inteiro', () => {
    expect(catalogoDoSeletor.length).toBeGreaterThanOrEqual(5);
    expect(new Set(catalogoDoSeletor).size).toBe(catalogoDoSeletor.length);
    expect(catalogoDoSeletor).toContain('claude-sonnet-4.6');
  });

  it('converte o id da API para o id de produto do seletor', () => {
    expect(modeloCanonico('claude-sonnet-4-6')).toBe('claude-sonnet-4.6');
    expect(modeloCanonico('claude-haiku-4-5')).toBe('claude-haiku-4.5');
    expect(modeloCanonico('claude-haiku-4-5-20251001')).toBe('claude-haiku-4.5');
    expect(modeloCanonico('CLAUDE-OPUS-4-6')).toBe('claude-opus-4.6');
  });

  it('nao inventa modelo: id desconhecido volta como veio', () => {
    expect(modeloCanonico('gpt-4o')).toBe('gpt-4o');
    expect(modeloCanonico('modelo-exotico')).toBe('modelo-exotico');
    expect(modeloCanonico(null)).toBe('');
    expect(modeloCanonico(undefined)).toBe('');
  });

  it('todo template de agente nasce com modelo que o seletor reconhece', () => {
    const fora = AGENT_TEMPLATES.map((t) => t.config.model).filter(
      (m) => !catalogoDoSeletor.includes(modeloCanonico(m)),
    );
    expect(fora).toEqual([]);
  });

  it('o valor gravado pelo seletor e valido para a UI', () => {
    catalogoDoSeletor.forEach((id) => {
      expect(id).toBe(modeloCanonico(id));
    });
    // guarda: o id de API antigo, se gravado direto, sairia do catalogo
    expect(catalogoDoSeletor.includes('claude-sonnet-4-6' as LLMModel)).toBe(false);
  });
});
