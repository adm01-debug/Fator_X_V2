import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 149 do `docs/auditoria-design/PLANO-150.md`.
 *
 * A tela `/docs/typography` deixou de ser só a tabela da escala tipográfica e virou a
 * referência viva do sistema: cor, espaço, raio, elevação e cada componente base em
 * seus estados, montados com os componentes reais (não com exemplo em HTML solto).
 *
 * O que este teste guarda:
 *  1. as seções existem e os componentes reais estão montados;
 *  2. todo token de cor citado existe em `tailwind.config.ts` (a página não anuncia
 *     cor que não gera CSS - foi o defeito de 72 classes que a E148 corrigiu);
 *  3. a página não usa largura fixa que estoure 375 px.
 *
 * O item 3 é medido por leitura de fonte: o ambiente de teste roda em jsdom, que não
 * faz layout, então `scrollWidth` ali é sempre 0 e um teste de largura real daria
 * verde mentiroso. A medição de verdade em navegador é a E150 (`e2e/layout.spec.ts`).
 */
vi.mock('@/components/shared/PageHeader', () => ({
  PageHeader: ({ title, description }: { title: string; description?: string }) => (
    <header>
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </header>
  ),
}));

const { default: TypographyDocsPage } = await import('@/pages/TypographyDocsPage');

const fonte = readFileSync(resolve(process.cwd(), 'src/pages/TypographyDocsPage.tsx'), 'utf-8');
const config = readFileSync(resolve(process.cwd(), 'tailwind.config.ts'), 'utf-8');

describe('E149 - /docs/typography como referência do design system', () => {
  it('monta as seções de escala, cor, espaço, forma e elevação', () => {
    render(<TypographyDocsPage />);
    for (const titulo of [
      /Escala tipográfica/,
      /^Cores$/,
      /Espaçamento/,
      /Raio e elevação/,
      /Botões/,
      /^Campos$/,
      /Etiquetas e situação/,
      /Cartão de métrica/,
      /^Tabela$/,
      /Vazio, erro e confirmação/,
      /Tokens bloqueados/,
      /Padrões de uso/,
    ]) {
      expect(screen.getByRole('heading', { name: titulo })).toBeTruthy();
    }
  });

  it('usa os componentes reais, não exemplo em HTML solto', () => {
    render(<TypographyDocsPage />);
    expect(screen.getByRole('status', { name: /Nenhum agente ainda/ })).toBeTruthy();
    expect(screen.getByText(/Execuções hoje/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Abrir confirmação/ })).toBeTruthy();
    expect(screen.getByLabelText(/Nome do agente/)).toBeTruthy();
    expect(screen.getByLabelText(/E-mail/)).toBeTruthy();
    expect(screen.getByText(/A consulta falhou/)).toBeTruthy();
    expect(screen.getByText(/Informe um e-mail/)).toBeTruthy();
    // StatusBadge: o valor cru do banco vira rótulo em português.
    expect(screen.getByText('Parcial')).toBeTruthy();
    expect(screen.getByText('Aguardando')).toBeTruthy();
  });

  it('toda família de cor citada na página existe no tailwind.config.ts', () => {
    // Lista fechada: se a página usar uma cor fora dela, este teste acusa.
    const declaradas = [
      'background',
      'foreground',
      'card',
      'popover',
      'primary',
      'secondary',
      'muted',
      'accent',
      'destructive',
      'border',
      'input',
      'ring',
      'success',
      'warning',
      'info',
      'sidebar',
      'nexus-cyan',
      'nexus-emerald',
      'nexus-amber',
      'nexus-rose',
      'nexus-blue',
      'nexus-green',
      'nexus-yellow',
      'nexus-red',
      'nexus-purple',
      'nexus-orange',
      'nexus-gold',
      'nexus-teal',
      'nexus-glow',
      'nexus-surface-1',
      'nexus-surface-2',
      'nexus-surface-3',
    ];

    // Cada família declarada precisa existir de fato no config.
    const faltando = declaradas.filter((f) => {
      if (config.includes('"' + f + '"') || config.includes("'" + f + "'")) return false;
      if (f.startsWith('nexus-')) {
        const filha = f.slice(6);
        return (
          !config.includes(filha + ':') &&
          !config.includes("'" + filha + "':") &&
          !config.includes('"' + filha + '":')
        );
      }
      return !config.includes(f + ':');
    });
    expect(faltando).toEqual([]);

    // E toda cor usada na página precisa estar na lista fechada.
    const usadas = new Set<string>();
    const reUso =
      /(?:^|[\s"'`])(?:bg|text|border|ring|from|to|via)-([a-z][a-z0-9]*(?:-[a-z0-9]+)*?)(?:\/\d+)?(?=[\s"'`)]|$)/g;
    const escala = new Set([
      'meta',
      'caption',
      'body',
      'body-sm',
      'body-lg',
      'title',
      'title-sm',
      'title-lg',
      'hero',
      'hero-lg',
      'numeric',
      'left',
      'right',
      'center',
      'balance',
      'ellipsis',
      'b',
      'muted-foreground',
      't',
    ]);
    let u: RegExpExecArray | null;
    while ((u = reUso.exec(fonte))) {
      const nome = u[1];
      if (escala.has(nome)) continue;
      usadas.add(nome);
    }
    expect([...usadas].filter((n) => !declaradas.includes(n))).toEqual([]);
    expect(usadas.size).toBeGreaterThan(8);
  });

  it('não usa largura fixa que estoure 375 px', () => {
    // `max-w-[Npx]` é teto (encolhe abaixo), então só `w-[Npx]`/`min-w-[Npx]` contam.
    const larguras = [...fonte.matchAll(/(?<![a-z-])(?:min-)?w-\[(\d+)px\]/g)].map((x) =>
      Number(x[1]),
    );
    expect(larguras.filter((n) => n > 375)).toEqual([]);
    expect(/grid-cols-\[repeat\(auto-fill/.test(fonte)).toBe(true);
    // Toda tabela larga fica dentro de um container com rolagem própria.
    const tabelas = (fonte.match(/<Table\b/g) || []).length;
    const rolagens = (fonte.match(/overflow-x-auto/g) || []).length;
    expect(rolagens).toBeGreaterThanOrEqual(tabelas - 1);
  });
});
