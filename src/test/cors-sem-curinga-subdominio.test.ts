/**
 * CORS — nenhum curinga sobre domínio de hospedagem compartilhada.
 *
 * Etapa 113 do `docs/qa/04-PLANO.md` (SEC-08).
 *
 * `lovable.app`, `lovable.dev`, `supabase.co` e `vercel.app` são domínios em que
 * qualquer pessoa publica um subdomínio. Com o curinga, uma página hostil em
 * `qualquer-coisa.lovable.app` passava pela origem permitida das ~89 edges.
 *
 * O defeito era estrutural, não do regex: regex sobre domínio compartilhado não
 * produz confiança. A correção separa produção (lista exata) de
 * desenvolvimento (`ALLOWED_DEV_ORIGINS`, vazia em produção).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const fonte = readFileSync(resolve(process.cwd(), 'supabase/functions/_shared/cors.ts'), 'utf-8');
// Remover `//` por regex casaria dentro de strings (`'https://…'`) e apagaria a
// própria lista que o guard mede — daí o filtro por linha.
let dentroDeBloco = false;
const semComentario = fonte
  .split('\n')
  .map((linha) => {
    if (dentroDeBloco) {
      if (linha.includes('*/')) dentroDeBloco = false;
      return '';
    }
    if (linha.trimStart().startsWith('/*')) {
      if (!linha.includes('*/')) dentroDeBloco = true;
      return '';
    }
    if (linha.trimStart().startsWith('//') || linha.trimStart().startsWith('*')) return '';
    return linha;
  })
  .join('\n');
const compacto = semComentario.replace(/\s+/g, ' ');
const linhas = semComentario.split('\n').map((l) => l.trim());

/** Domínios em que qualquer pessoa publica um subdomínio. */
const COMPARTILHADOS = ['lovable.app', 'lovable.dev', 'supabase.co', 'vercel.app'];

/**
 * Domínios compartilhados que o código aceita por curinga: literal de regex (`.*`, `.+`, `[^.]+`,
 * `\w+`… antes do domínio), string com `*.`, ou comparação por sufixo (`endsWith('.vercel.app')`).
 */
function curingasEm(codigo: string): string[] {
  return COMPARTILHADOS.filter((dominio) => {
    const escapado = dominio.replace('.', '\\\\?\\.');
    return [
      new RegExp(`(?:[*+?]|\\{\\d+,?\\d*\\})\\)?\\\\?\\.${escapado}`),
      new RegExp(`\\*\\.${escapado}`),
      new RegExp(`endsWith\\(\\s*['"\`]\\.?${escapado}`),
    ].some((re) => re.test(codigo));
  });
}

describe('CORS — origens', () => {
  it('não há regex com subdomínio curinga sobre domínio compartilhado', () => {
    expect(curingasEm(compacto), 'curinga de subdomínio voltou').toEqual([]);
  });

  it('o detector acusa o curinga nas formas em que ele pode voltar', () => {
    for (const forma of [
      '/^https:\\/\\/.*\\.lovable\\.app$/.test(o)',
      '/^https:\\/\\/[a-z0-9-]+\\.lovable\\.app$/.test(o)',
      '/^https:\\/\\/([^.]+)\\.lovable\\.app$/.test(o)',
      '/^https:\\/\\/\\w{1,63}\\.lovable\\.app$/.test(o)',
      "'https://*.lovable.app'",
      "o.endsWith('.lovable.app')",
    ]) {
      expect(curingasEm(forma), forma).toEqual(['lovable.app']);
    }
    expect(curingasEm("'https://superagent-lab.lovable.app', `https://${REF}.supabase.co`")).toEqual([]);
  });

  it('o próprio projeto em supabase.co é a origem exata aceita', () => {
    expect(linhas).toContain(
      'if (o === `https://${PROJETO_DE_PRODUCAO}.supabase.co`) return true;',
    );
  });

  it('as origens de preview vêm de variável de ambiente, não do código', () => {
    expect(compacto).toContain("Deno.env.get('ALLOWED_DEV_ORIGINS')");
    expect(compacto, 'a lista precisa alimentar a checagem de origem').toMatch(
      /ALLOWED_ORIGINS_DE_DESENVOLVIMENTO\.includes\(o\)/,
    );
  });

  it('a lista de produção continua exata e inclui o host publicado', () => {
    expect(linhas).toContain("'https://fator-x-v2.vercel.app',");
    expect(linhas).toContain("'https://app.promobrindes.com.br',");
    // Armadilha principal da etapa 113: o front de produção subia pelo curinga
    // `*.lovable.app`; sem ele, o host precisa estar aqui ou o app para.
    expect(linhas).toContain("'https://superagent-lab.lovable.app',");
  });

  it('não emite Access-Control-Allow-Credentials', () => {
    // Credencial em CORS com origem dinâmica é outra classe de problema; o token
    // mora em localStorage e não precisa disso.
    expect(compacto.toLowerCase()).not.toContain('access-control-allow-credentials');
  });
});
