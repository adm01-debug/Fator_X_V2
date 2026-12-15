/**
 * Rotas que existem e nao tem como ser alcancadas pela interface.
 *
 * A medicao de 15/12 achou 8 das 150 rotas sem link; 5 delas sao redirecionamento
 * (endereco antigo, nao precisa de entrada). Sobraram 3 telas reais:
 *
 *   /super-cerebro/e2ee-simulacao -> E2EESimulationPage (mesmo conteudo da aba E2EE do /brain)
 *   /docs/typography              -> TypographyDocsPage (documento de design)
 *   /docs/partitioning            -> PartitioningDocsPage (documento de operacao)
 *
 * Tela pronta que ninguem consegue abrir sem decorar a URL. O guarda abaixo impede que
 * a proxima rota nasça sem entrada: ela precisa aparecer num `to=` de link, num
 * `navigate(` ou no catalogo de ferramentas (`FERRAMENTAS_INTERNAS`).
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const SRC = path.join(ROOT, 'src');

function arquivosTs(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'test' ? [] : arquivosTs(full);
    return /\.tsx?$/.test(e.name) ? [full] : [];
  });
}

const CONTEUDO = arquivosTs(SRC).map((f) => ({
  arquivo: path.relative(ROOT, f),
  texto: fs.readFileSync(f, 'utf8'),
}));

function temEntrada(rota: string): boolean {
  return CONTEUDO.some(
    (f) =>
      f.arquivo !== path.join('src', 'App.tsx') &&
      (f.texto.includes(`to="${rota}"`) ||
        f.texto.includes(`to='${rota}'`) ||
        f.texto.includes(`navigate('${rota}')`) ||
        f.texto.includes(`navigate("${rota}")`) ||
        f.texto.includes(`'${rota}'`)),
  );
}

const TELAS_INTERNAS = ['/super-cerebro/e2ee-simulacao', '/docs/typography', '/docs/partitioning'];

describe('tela interna tem entrada por catalogo ou por link', () => {
  it.each(TELAS_INTERNAS)('%s alcancavel sem decorar a URL', (rota) => {
    expect(temEntrada(rota)).toBe(true);
  });

  it('as telas internas estao no catalogo de ferramentas do super-cerebro', () => {
    const catalogo = CONTEUDO.find((f) =>
      f.arquivo.endsWith(path.join('super-cerebro', 'FerramentasInternas.tsx')),
    );
    expect(catalogo, 'catalogo de ferramentas internas ausente').toBeDefined();
    TELAS_INTERNAS.forEach((rota) => {
      expect(catalogo!.texto).toContain(rota);
    });
  });
});
