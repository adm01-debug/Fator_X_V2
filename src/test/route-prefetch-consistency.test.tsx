import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const lerFonte = (rel: string) => readFileSync(resolve(__dirname, rel), 'utf8');

const chavesDoPrefetch = (fonte: string): string[] =>
  [...fonte.matchAll(/^\s*'([^']+)':/gm)].map((m) => m[1]);

const caminhosDoApp = (fonte: string): Set<string> =>
  new Set([...fonte.matchAll(/path=["']([^"']+)["']/g)].map((m) => m[1]));

describe('routePrefetch: as chaves apontam para rotas que existem', () => {
  const prefetch = lerFonte('../lib/routePrefetch.ts');
  const app = lerFonte('../App.tsx');
  const caminhos = caminhosDoApp(app);
  const chaves = chavesDoPrefetch(prefetch);

  it('lê um mapa de prefetch não vazio', () => {
    expect(chaves.length).toBeGreaterThan(30);
    expect(caminhos.size).toBeGreaterThan(50);
  });

  it('nenhuma chave aponta para rota inexistente no App.tsx', () => {
    const orfas = chaves.filter((k) => !caminhos.has(k));
    expect(orfas, `chaves sem rota correspondente em App.tsx:\n${orfas.join('\n')}`).toEqual([]);
  });

  it('as rotas de observabilidade e GRC estão cobertas com o caminho real', () => {
    const obrigatorias = [
      '/observability/slo',
      '/observability/chaos',
      '/observability/synthetic',
      '/observability/cost-anomalies',
      '/observability/game-days',
      '/observability/playbooks',
      '/observability/oncall',
      '/observability/dr-drills',
      '/observability/postmortems',
      '/security/sbom',
      '/security/vulnerabilities',
      '/security/pentests',
      '/security/risks',
      '/security/vendors',
      '/security/bcp',
      '/security/changes',
      '/security/ir',
      '/security/assets',
    ];
    const faltando = obrigatorias.filter((r) => !chaves.includes(r));
    expect(faltando, `sem prefetch:\n${faltando.join('\n')}`).toEqual([]);
  });

  it('nenhuma chave tem parâmetro — prefetchRoute compara a string exata do to', () => {
    expect(chaves.filter((k) => k.includes(':') || k.includes('*'))).toEqual([]);
  });
});
