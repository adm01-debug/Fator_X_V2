/**
 * Etapa 189 — o middlewarePipelineService existe e NÃO está ligado.
 *
 * O estado era: 397 linhas de pipeline, e o painel que "ligava" dizia que estava tudo
 * funcionando. A decisão (ADR-009) é manter o código com estado declarado. Este guard
 * trava duas coisas que o estado declarado poderia perder em silêncio:
 *   1. alguém ligar o pipeline em produção sem ADR novo;
 *   2. a UI deixar de dizer que é simulado.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const raiz = process.cwd();
const SERVICE = 'src/services/middlewarePipelineService.ts';
const ler = (rel: string) => readFileSync(join(raiz, rel), 'utf8');

function arquivosDeProducao(dir: string): string[] {
  const out: string[] = [];
  for (const nome of readdirSync(join(raiz, dir))) {
    const rel = `${dir}/${nome}`;
    if (statSync(join(raiz, rel)).isDirectory()) out.push(...arquivosDeProducao(rel));
    else if (/\.(ts|tsx)$/.test(nome) && !/\.(test|spec)\.tsx?$/.test(nome)) out.push(rel);
  }
  return out;
}

describe('middlewarePipelineService desligado (etapa 189)', () => {
  it('PROVA NEGATIVA: nada em produção consome o pipeline, só o barril exporta', () => {
    const importadores = arquivosDeProducao('src')
      .filter((rel) => rel !== SERVICE)
      .filter((rel) => /from\s+['"][^'"]*middlewarePipelineService['"]/.test(ler(rel)))
      .sort();
    expect(importadores).toEqual(['src/services/index.ts']);
  });

  it('o próprio service declara que não está ligado e por quê', () => {
    const src = ler(SERVICE);
    expect(src).toContain('Etapa 189: este pipeline NÃO está ligado');
    expect(src).toContain('ADR-009');
  });

  it('o painel diz que é simulado e não importa o service', () => {
    const painel = ler('src/components/monitoring/MiddlewarePipelinePanel.tsx');
    expect(painel).toContain('simulado');
    expect(painel).toContain('não aplicada ao tráfego');
    expect(painel).not.toMatch(/from\s+['"][^'"]*middlewarePipelineService['"]/);
  });

  it('o ADR que registra a decisão existe', () => {
    expect(ler('docs/adr/009-middleware-pipeline-desligado.md')).toContain('ADR-009');
  });
});
