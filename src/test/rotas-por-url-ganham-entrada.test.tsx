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
 * Tela pronta que ninguem consegue abrir sem decorar a URL. O guarda abaixo le as rotas do
 * proprio App.tsx e impede que a proxima nasça sem entrada: ela precisa aparecer num `to=` de
 * link, num `navigate(` ou num item de menu/catalogo.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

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

const TUDO = CONTEUDO.filter((f) => f.arquivo !== path.join('src', 'App.tsx'))
  .map((f) => f.texto)
  .join('\n');
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Alguém leva o usuário até a rota: link, `navigate(` ou item de menu/catálogo. Menção solta não conta. */
function temEntrada(rota: string): boolean {
  const alvo = rota.includes(':')
    ? // `/x/:id` é aberta por template: `/x/${id}`.
      '`[^`]*' + rota.split(/:\w+/).slice(0, 2).map(escapar).join('[$][{][^`]*[}]') + '[^`]*`'
    : `['"\`]${escapar(rota)}(?:[?#][^'"\`]*)?['"\`]`;
  return new RegExp(
    `(?:\\b(?:to|href)=\\{?\\s*${alvo}|\\bnavigate\\(\\s*${alvo}|\\b(?:to|href|url|path|rota|route|link|destino)\\s*:\\s*${alvo})`,
  ).test(TUDO);
}

/** As rotas do `App.tsx`, sem o coringa e sem as que só redirecionam. */
function rotasComTela(): string[] {
  const app = path.join(SRC, 'App.tsx');
  const fonte = ts.createSourceFile(
    app,
    fs.readFileSync(app, 'utf8'),
    ts.ScriptTarget.ES2022,
    true,
    ts.ScriptKind.TSX,
  );
  const rotas: string[] = [];
  const visitar = (n: ts.Node) => {
    if (
      (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) &&
      n.tagName.getText() === 'Route'
    ) {
      const attr = Object.fromEntries(
        n.attributes.properties
          .filter(ts.isJsxAttribute)
          .map((a) => [a.name.getText(), a.initializer?.getText() ?? '']),
      );
      const rota = attr.path?.replace(/^\W*?(?=[/*])|["'{}]+$/g, '');
      if (rota && rota !== '*' && !/<Navigate\b/.test(attr.element ?? '')) rotas.push(rota);
    }
    ts.forEachChild(n, visitar);
  };
  visitar(fonte);
  return rotas;
}

/** Abertas de fora do app, por endereço que o próprio app monta e entrega. */
const ENTRADA_EXTERNA: Record<string, string> = {
  '/reset-password': '/reset-password`', // link do e-mail de troca de senha (AuthContext)
  '/share/n': '/share/n#${', // nota compartilhada (shareService)
};

const TELAS_INTERNAS = ['/super-cerebro/e2ee-simulacao', '/docs/typography', '/docs/partitioning'];

describe('tela interna tem entrada por catalogo ou por link', () => {
  it('toda rota do App.tsx que abre tela é alcançável pela interface', () => {
    const rotas = rotasComTela();
    expect(rotas.length).toBeGreaterThan(100);
    const semEntrada = rotas.filter((r) => !(r in ENTRADA_EXTERNA) && !temEntrada(r));
    expect(semEntrada).toEqual([]);
  });

  it.each(Object.entries(ENTRADA_EXTERNA))('%s é montada pelo app para uso externo', (_r, trecho) => {
    expect(TUDO).toContain(trecho);
  });

  it('menção solta à rota não conta como entrada', () => {
    expect(temEntrada('/reset-password')).toBe(false);
    expect(temEntrada('/rota-que-nao-existe')).toBe(false);
  });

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
