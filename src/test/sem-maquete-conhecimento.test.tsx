import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapas 132 e 133 do `docs/qa/04-PLANO.md` (achado UI-MOCK-01).
 *
 *  - `RealtimeVectorCharts` exibia um card "Vector Telemetry" com selo "Live",
 *    série de latência e histograma de score — todos fixos, porque telemetria de
 *    busca vetorial não existe no sistema.
 *  - `RagVersionControl` exibia histórico de versões de pipeline com autor e
 *    data inventados (inclusive citando Pinecone, que não é usado).
 *
 * Este teste impede que as duas maquetes voltem para `KnowledgePage`.
 */
const raiz = resolve(__dirname, '..');
const pagina = readFileSync(resolve(raiz, 'pages/KnowledgePage.tsx'), 'utf8');

describe('KnowledgePage não exibe telemetria nem versionamento inventados', () => {
  it('não renderiza RealtimeVectorCharts nem mantém o componente', () => {
    expect(existsSync(resolve(raiz, 'components/knowledge/RealtimeVectorCharts.tsx'))).toBe(false);
    expect(pagina).not.toMatch(/RealtimeVectorCharts/);
    expect(pagina).not.toMatch(/Vector Telemetry/);
    expect(pagina).not.toMatch(/48ms avg/);
  });

  it('não renderiza RagVersionControl nem mantém o componente', () => {
    expect(existsSync(resolve(raiz, 'components/knowledge/RagVersionControl.tsx'))).toBe(false);
    expect(pagina).not.toMatch(/RagVersionControl/);
    expect(pagina).not.toMatch(/Pinecone/);
  });

  it('não afirma latência nem precisão de busca sem medição', () => {
    expect(pagina).not.toMatch(/12ms avg/);
    expect(pagina).not.toMatch(/94\.2%/);
  });

  it('mantém o dado real de embeddings', () => {
    expect(pagina).toMatch(/<VectorIndexesStatus \/>/);
  });
});
