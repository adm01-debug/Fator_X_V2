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
    // e o rótulo com esse htmlFor é o do texto esperado, na mesma linha
    const linha = fonte
      .split('\n')
      .find((l) => l.includes('htmlFor={`' + id + '`}'));
    expect(linha).toBeDefined();
    expect(linha).toContain(`>${rotulo}</label>`);
  });

  it('o rótulo Avatar virou rótulo de grupo acessível, não `htmlFor` para um emoji', () => {
    const fonte = ler('src/components/agent-builder/modules/IdentityModule.tsx');
    expect(fonte).toContain('const avatarLabelId = useId();');
    expect(fonte).toMatch(/<span id=\{avatarLabelId\}[^>]*>Avatar<\/span>/);
    expect(fonte).toMatch(/role="radiogroup"\s+aria-labelledby=\{avatarLabelId\}/);
    expect(fonte).toMatch(/role="radio"\s+aria-checked=\{agent\.avatar_emoji === emoji\}/);
    // htmlFor para o primeiro emoji faria o clique no texto "Avatar" selecionar emoji
    expect(fonte).not.toMatch(/<label[^>]*htmlFor[\s\S]{0,200}Avatar/);
  });

  it('as supressões de arquivo inteiro não voltaram', () => {
    for (const f of ['ToolsModule.tsx', 'RAGModule.tsx', 'IdentityModule.tsx']) {
      expect(ler(`src/components/agent-builder/modules/${f}`)).not.toContain(
        'eslint-disable jsx-a11y/label-has-associated-control'
      );
    }
  });
});
