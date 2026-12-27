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
 * Etapa 304: os paineis foram reimplementados com dado real (vector_indexes,
 * chunks.embedding_status, document_ingestions). O guard passa a barrar o
 * conteudo ficticio, nao o nome do componente, o que protege contra a
 * regressao real (numero inventado na tela) sem proibir a tela funcional.
 */
const raiz = resolve(__dirname, '..');
const pagina = readFileSync(resolve(raiz, 'pages/KnowledgePage.tsx'), 'utf8');

describe('KnowledgePage não exibe telemetria nem versionamento inventados', () => {
  it('RealtimeVectorCharts nao exibe telemetria inventada', () => {
    const cam = resolve(raiz, 'components/knowledge/RealtimeVectorCharts.tsx');
    expect(existsSync(cam), 'componente renomeado ou movido: atualize o guard').toBe(true);
    const componente = readFileSync(cam, 'utf8');
    expect(pagina).not.toMatch(/Vector Telemetry/);
    expect(pagina).not.toMatch(/48ms avg/);
    expect(componente).not.toMatch(/Vector Telemetry/);
    expect(componente).not.toMatch(/48ms avg/);
    expect(componente).not.toMatch(/latencyData/);
    expect(componente).not.toMatch(/scoreDistribution/);
  });

  it('RagVersionControl nao exibe versionamento inventado', () => {
    const cam = resolve(raiz, 'components/knowledge/RagVersionControl.tsx');
    expect(existsSync(cam), 'componente renomeado ou movido: atualize o guard').toBe(true);
    const componente = readFileSync(cam, 'utf8');
    expect(pagina).not.toMatch(/Pinecone/);
    expect(componente).not.toMatch(/Pinecone/);
    expect(componente).not.toMatch(/v2\.4\.0/);
    expect(componente).not.toMatch(/BGE-Large fallback enabled/);
    expect(componente).toMatch(/getRagIndexVersions/);
  });

  it('não afirma latência nem precisão de busca sem medição', () => {
    expect(pagina).not.toMatch(/12ms avg/);
    expect(pagina).not.toMatch(/94\.2%/);
  });

  it('o diagrama de ingestão não se apresenta como execução ao vivo', () => {
    expect(pagina).not.toMatch(/Multi-Thread/);
    expect(pagina).not.toMatch(/animate-spin-slow/);
    expect(pagina).not.toMatch(/name: 'Metadata'/);
  });

  it('mantém o dado real de embeddings', () => {
    expect(pagina).toMatch(/<VectorIndexesStatus \/>/);
  });
});
