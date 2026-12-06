import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Guard contra telas que confundem "não consegui ler" com "não há nada".
 *
 * Contexto: 47 telas usavam `useQuery` e liam só `data`. Quando a consulta
 * falhava, a tela mostrava a mensagem de lista vazia — na trilha de auditoria
 * isso significa "nada aconteceu no período", e na paleta de comando significa
 * "esse item não existe no workspace". As etapas 224–236 corrigiram as telas;
 * este guard impede que a tela nº 60 nasça com o mesmo defeito.
 *
 * A regra não exige forma específica de render (bloco, banner ou inline):
 * exige que o arquivo **leia** o erro da consulta em algum ponto observável.
 */

const COMPONENTS_DIR = join(process.cwd(), 'src', 'components');

/**
 * Órfãos do inventário §3.1: componentes sem importador. Ligá-los ao guard
 * exigiria corrigir código que ninguém renderiza. Qualquer nome novo nesta
 * lista é sinal de que alguém está contornando o guard em vez de tratar a tela.
 */
const ORFAOS = new Set([
  'src/components/dashboard/BudgetWidget.tsx',
  'src/components/dashboard/CostAnomalyWidget.tsx',
  'src/components/integrations/WhatsAppLiveConsole.tsx',
]);

/**
 * Piso do universo. Hoje são 90 arquivos; o plano mediu 83 antes das correções
 * da onda 5. Se a varredura devolver muito menos, ela quebrou (mudança de
 * layout de pastas, extensão diferente) e estaria passando de graça.
 */
const UNIVERSO_MINIMO = 70;

function collectTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...collectTsxFiles(full));
    } else if (entry.endsWith('.tsx') && !entry.endsWith('.test.tsx')) {
      out.push(full);
    }
  }
  return out;
}

const USA_QUERY = /\buse(?:Infinite)?Query\s*\(/;

/** `logger.error(…)`, `console.error(…)` e `toast.error(…)` não são tratamento de consulta. */
const LOG_APENAS = /\b(?:logger|console|toast)\.error\s*\(/g;

/**
 * Marcadores de leitura observável do estado de erro.
 * `isError` cobre o destruture do react-query; `error` isolado cobre o alias
 * (`const erroConsulta = error`), e `<QueryErrorState` cobre o render direto.
 */
const TRATA_ERRO = /\bisError\b|\bQueryErrorState\b|(?:^|[^.\w])error(?:[^.\w]|$)/;

/**
 * Remove as chamadas de log para que um `catch` de mutation não faça o arquivo
 * parecer tratado. Esta é a armadilha registrada no plano: `SkillsModule.tsx`
 * casava "error" três vezes e não tratava consulta nenhuma.
 */
function semLogs(conteudo: string): string {
  return conteudo.replace(LOG_APENAS, '/* log */');
}

describe('toda tela com useQuery lê o estado de erro da consulta', () => {
  const candidatos = collectTsxFiles(COMPONENTS_DIR).filter((f) =>
    USA_QUERY.test(readFileSync(f, 'utf-8')),
  );
  const alvo = candidatos.filter((f) => {
    const rel = f.replace(/\\/g, '/');
    const idx = rel.indexOf('src/components/');
    return idx >= 0 && !ORFAOS.has(rel.slice(idx));
  });

  it('a varredura encontra o universo esperado de componentes', () => {
    // Sem este piso, uma varredura quebrada devolveria zero e todos os testes
    // abaixo passariam vazios, dando falsa sensação de cobertura.
    expect(alvo.length).toBeGreaterThan(UNIVERSO_MINIMO);
  });

  it('não há tela lendo apenas os dados da consulta', () => {
    const ofensores = alvo.filter((f) => !TRATA_ERRO.test(semLogs(readFileSync(f, 'utf-8'))));
    expect(
      ofensores.map((f) => f.replace(process.cwd(), '').replace(/\\/g, '/')),
      'A consulta pode falhar; leia `isError`/`error` e mostre o aviso antes do conteúdo. ' +
        'Se a falha for intencionalmente tolerada, registre a exceção em ORFAOS com justificativa.',
    ).toEqual([]);
  });

  it('a lista de órfãos continua existindo no código', () => {
    const existentes = new Set(collectTsxFiles(COMPONENTS_DIR).map((f) => f.replace(/\\/g, '/')));
    const sumiram = [...ORFAOS].filter(
      (rel) => !existentes.has(join(process.cwd(), rel).replace(/\\/g, '/')),
    );
    expect(
      sumiram,
      'Órfão apagado: remova da lista para o guard não mascarar arquivo futuro.',
    ).toEqual([]);
  });

  it('`logger.error` sozinho não aprova uma tela', () => {
    // Prova negativa da exclusão de log: um arquivo que só registra o erro não
    // trata a consulta. Sem esta garantia, a armadilha registrada no plano
    // (log de mutation casando "error" sem nenhuma leitura de consulta) volta.
    const soLog = [
      "const { data } = useQuery({ queryKey: ['x'], queryFn: f });",
      "logger.error('falhou', e);",
      "toast.error('erro');",
      'console.error(e);',
    ].join('\n');
    // PROVA NEGATIVA EXECUTADA: este assert já foi invertido (toBe(true)) e o
    // caso falhou, confirmando que a exclusão de log é o que faz isto passar.
    expect(TRATA_ERRO.test(semLogs(soLog))).toBe(false);

    expect(TRATA_ERRO.test(semLogs(soLog + '\nconst erroConsulta = error;'))).toBe(true);
    expect(TRATA_ERRO.test(semLogs(soLog + '\nif (isError) return null;'))).toBe(true);
    expect(TRATA_ERRO.test(semLogs(soLog + '\nreturn <QueryErrorState error={e} />;'))).toBe(true);
  });
});
