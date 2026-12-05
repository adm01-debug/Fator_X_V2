/**
 * Etapa 295 do `docs/qa/04-PLANO.md` (DOM-01).
 *
 * O visualizador de `.docx` sanitizava com `DOMPurify.sanitize(value, { USE_PROFILES:
 * { html: true } })` -- o perfil generico, que libera iframe/object/embed, form/input e
 * qualquer esquema de URI. O projeto tem `src/lib/sanitize.ts`, cujo cabecalho diz
 * "uso obrigatorio em qualquer renderizacao de conteudo gerado por usuario".
 *
 * O plano levantou a HIPOTESE de que o perfil do projeto quebraria as imagens que o
 * `mammoth` embute como `data:image/...`. Medido aqui: nao quebra -- o caso fica no
 * teste porque e o que justifica escolher a politica de documento em vez de uma mais
 * fechada, e para que uma futura mudanca de regexp nao descubra isso em producao.
 */
import { describe, it, expect } from 'vitest';
import { sanitizeDocumentHtml, sanitizeRichText } from '@/lib/sanitize';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('sanitização de documento convertido (etapa 295)', () => {
  it('preserva a imagem embutida que o mammoth gera (data: em img/src)', () => {
    const out = sanitizeDocumentHtml(`<p>Texto</p><img src="${PNG}" alt="figura">`);
    expect(out).toContain('data:image/png;base64');
    expect(out).toContain('alt="figura"');
    expect(out).toContain('<p>Texto</p>');
  });

  it('data: em href é removido (vetor de navegação, não de imagem)', () => {
    const out = sanitizeDocumentHtml(
      '<a href="data:text/html;base64,PHNjcmlwdD4=">clique</a>'
    );
    expect(out).not.toContain('data:text/html');
    expect(out).toContain('clique');
  });

  it.each(['iframe', 'object', 'embed', 'form', 'input', 'script', 'style'])(
    'bloqueia <%s> (o perfil genérico liberava)',
    (tag) => {
      const out = sanitizeDocumentHtml(`<${tag} src="https://exemplo.com/x"></${tag}>`);
      expect(out.toLowerCase()).not.toContain(`<${tag}`);
    }
  );

  it('handlers de evento não passam', () => {
    const out = sanitizeDocumentHtml(
      '<img src="https://exemplo.com/a.png" onerror="alert(1)">'
    );
    expect(out).not.toContain('onerror');
  });

  it('preserva a formatação que um documento tem de verdade (tabela, título, lista)', () => {
    const out = sanitizeDocumentHtml(
      '<h1>T</h1><ul><li>a</li></ul><table><tr><td>c</td></tr></table>'
    );
    expect(out).toContain('<h1>T</h1>');
    expect(out).toContain('<li>a</li>');
    expect(out).toContain('<td>c</td>');
  });

  it('o texto rico continua preservando a imagem embutida (medição que a etapa registrou)', () => {
    expect(sanitizeRichText(`<img src="${PNG}" alt="x">`)).toContain('data:image/png');
  });

  it('o visualizador deixou de chamar o DOMPurify direto', () => {
    const fonte = fs.readFileSync(
      path.join(ROOT, 'src/components/super-cerebro/DocumentViewerDialog.tsx'),
      'utf8'
    );
    expect(fonte).not.toMatch(/from ['"]dompurify['"]/);
    expect(fonte).not.toContain('USE_PROFILES');
    expect(fonte).toContain('sanitizeDocumentHtml(value)');
  });
});
