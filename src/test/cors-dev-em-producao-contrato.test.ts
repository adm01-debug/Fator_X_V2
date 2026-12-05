import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 114 do `docs/qa/04-PLANO.md` (SEC-09).
 *
 * `ENVIRONMENT=development` OU `DENO_ENV=development` desligava a lista de origens
 * permitidas das ~89 edge functions de uma vez e passava a ecoar qualquer origem.
 * Nada ligava isso ao projeto, então uma variável trocada por engano no painel abria
 * CORS em produção.
 *
 * Guard de forma, no idioma que o repo usa para edges (`embedding-dimension-contract`):
 * `_shared/cors.ts` é módulo Deno e usa `Deno.env`, que não existe sob Vitest — o
 * comportamento real não é observável aqui, mas a ORDEM da decisão é, e é ela que
 * regride quando alguém "limpa" a função.
 */
function lerCors(): string {
  const bruto = readFileSync(resolve(process.cwd(), 'supabase/functions/_shared/cors.ts'), 'utf-8');
  // Tira comentários: eles citam as próprias variáveis que o guard proíbe.
  return bruto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

function corpoDaFuncao(src: string, nome: string): string {
  const i = src.indexOf(`function ${nome}(`);
  expect(i, `função ${nome} não encontrada em _shared/cors.ts`).toBeGreaterThan(-1);
  const abre = src.indexOf('{', i);
  let nivel = 0;
  for (let j = abre; j < src.length; j++) {
    if (src[j] === '{') nivel++;
    else if (src[j] === '}') {
      nivel--;
      if (nivel === 0) return src.slice(abre, j + 1);
    }
  }
  throw new Error(`corpo de ${nome} não fechou`);
}

describe('CORS — modo desenvolvimento não pode valer em produção', () => {
  it('isDevelopment recusa antes de olhar as variáveis de ambiente', () => {
    const corpo = corpoDaFuncao(lerCors(), 'isDevelopment');
    const posGuarda = corpo.indexOf('ehProjetoDeProducao()');
    const posEnv = corpo.indexOf("Deno.env.get('ENVIRONMENT')");
    expect(
      posGuarda,
      'isDevelopment não consulta o projeto: uma variável reabre CORS',
    ).toBeGreaterThan(-1);
    expect(posEnv).toBeGreaterThan(-1);
    expect(
      posGuarda,
      'a guarda de projeto tem de vir ANTES das variáveis, senão não guarda nada',
    ).toBeLessThan(posEnv);
    expect(corpo, 'a guarda precisa devolver false de imediato').toMatch(
      /if\s*\(ehProjetoDeProducao\(\)\)\s*return false;/,
    );
  });

  it('na dúvida sobre o ambiente, assume produção (fecha, não abre)', () => {
    const corpo = corpoDaFuncao(lerCors(), 'ehProjetoDeProducao');
    // O catch tem de devolver true: false ali significaria "não é produção" e
    // reabriria exatamente o buraco.
    const catchIdx = corpo.indexOf('catch');
    expect(catchIdx).toBeGreaterThan(-1);
    expect(
      corpo.slice(catchIdx),
      'catch de ehProjetoDeProducao devolve false: abre a porta na dúvida',
    ).toMatch(/catch\s*{\s*return true;/);
  });

  it('nenhum caminho emite Access-Control-Allow-Origin: *', () => {
    // A etapa 114 pede a remocao do curinga, e a primeira versao desta PR o
    // deixou no lugar sem dizer — a revisao cobrou. Ele saiu: sem `Origin` nao
    // existe pedido CORS, e o caminho final devolve os headers sem ACAO.
    const src = lerCors();
    expect(src, "curinga '*' voltou ao cors.ts").not.toMatch(/'\*'/);
    expect(src, 'o ramo de desenvolvimento voltou a responder sem Origin').toMatch(
      /if\s*\(isDevelopment\(\)\s*&&\s*origin\)/,
    );
  });

  it('o ref do projeto de produção é o que o repo declara', () => {
    const src = lerCors();
    expect(src).toMatch(/const PROJETO_DE_PRODUCAO = 'qdlnzopxrlsoljcrcmzv'/);
    const config = readFileSync(resolve(process.cwd(), 'supabase/config.toml'), 'utf-8');
    expect(config, 'config.toml aponta para outro projeto que não o do guard').toMatch(
      /qdlnzopxrlsoljcrcmzv/,
    );
  });
});
