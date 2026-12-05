/**
 * Etapa 297 do `docs/qa/04-PLANO.md` (A11Y-01, 8 das 31 supressoes).
 *
 * Os tres modulos do Agent Builder abriam com `eslint-disable
 * jsx-a11y/label-has-associated-control` justificando "composite/custom control".
 * Em 7 dos 8 casos era falso: os `<input>` eram nativos e JA tinham `id` -- faltava so
 * o `htmlFor` no rotulo. O 8o (Avatar) e rotulo de GRUPO sobre uma grade de botoes.
 *
 * O teste confere o PAR (htmlFor == id do controle ao lado), nao a presenca do atributo:
 * um `htmlFor` apontando para o campo errado -- clicar em "URL" foca "Nome" -- passaria
 * num teste que so contasse ocorrencias.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const RAIZ = path.resolve(__dirname, '../..');
const ler = (rel: string) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');

const PARES: Array<[string, string, string]> = [
  ['ToolsModule.tsx', 'Nome', 'mcp-name-${server.id}'],
  ['ToolsModule.tsx', 'URL', 'mcp-url-${server.id}'],
  ['ToolsModule.tsx', 'Nome', 'api-name-${api.id}'],
  ['ToolsModule.tsx', 'URL', 'api-url-${api.id}'],
  ['ToolsModule.tsx', 'Descrição', 'api-desc-${api.id}'],
  ['RAGModule.tsx', 'Nome', 'rag-source-name-${source.id}'],
  ['RAGModule.tsx', 'Localização / URL', 'rag-source-location-${source.id}'],
];

describe('Agent Builder: rótulo ligado ao controle certo (etapa 297)', () => {
  it.each(PARES)('%s: o rótulo "%s" aponta para %s', (arquivo, rotulo, id) => {
    const fonte = ler(`src/components/agent-builder/modules/${arquivo}`);
    expect(fonte).toContain('htmlFor={`' + id + '`}');
    expect(fonte).toContain('id={`' + id + '`}');
    // O rotulo com esse htmlFor e o do texto esperado. O texto fica no proprio `htmlFor`
    // ou nas linhas seguintes do mesmo <label> -- o Prettier quebra o bloco, entao ancorar
    // em ">Rotulo</label>" na mesma linha mediria formatacao, nao a associacao.
    const linhas = fonte.split('\n');
    const i = linhas.findIndex((l) => l.includes('htmlFor={`' + id + '`}'));
    expect(i).toBeGreaterThan(-1);
    const bloco = linhas.slice(i, i + 5).join('\n');
    const fim = bloco.indexOf('</label>');
    expect(fim).toBeGreaterThan(-1);
    expect(bloco.slice(0, fim)).toContain(rotulo);
  });

  it('o rótulo Avatar virou rótulo de grupo acessível, não `htmlFor` para um emoji', () => {
    const fonte = ler('src/components/agent-builder/modules/IdentityModule.tsx');
    expect(fonte).toContain('const avatarLabelId = useId();');
    // O Prettier quebra o <span> em 3 linhas; medir a associacao, nao a formatacao.
    expect(fonte).toMatch(/<span id=\{avatarLabelId\}[^>]*>[\s\S]{0,20}Avatar[\s\S]{0,20}<\/span>/);
    expect(fonte).toMatch(/role="radiogroup"\s+aria-labelledby=\{avatarLabelId\}/);
    expect(fonte).toMatch(
      /role="radio"[\s\S]{0,120}aria-checked=\{agent\.avatar_emoji === emoji\}/,
    );
    // htmlFor para o primeiro emoji faria o clique no texto "Avatar" selecionar emoji
    expect(fonte).not.toMatch(/<label[^>]*htmlFor[\s\S]{0,200}Avatar/);
  });

  it('as supressões de arquivo inteiro não voltaram', () => {
    for (const f of ['ToolsModule.tsx', 'RAGModule.tsx', 'IdentityModule.tsx']) {
      expect(ler(`src/components/agent-builder/modules/${f}`)).not.toContain(
        'eslint-disable jsx-a11y/label-has-associated-control',
      );
    }
  });
});
