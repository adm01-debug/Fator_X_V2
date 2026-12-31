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
 * Dívida conhecida: telas que ainda não leem o erro de nenhuma consulta. Antes passavam
 * por conterem a palavra "error" em outro lugar (ou estavam isentas como "órfãs").
 * Só pode diminuir: nome novo aqui é contornar o guard em vez de tratar a tela.
 */
const DIVIDA = new Set([
  'src/components/agents/TemplateLinkedSkillsPanel.tsx',
  'src/components/crm/CadencesPanel.tsx',
  'src/components/crm/CrmEventAutomationPanel.tsx',
  'src/components/datahub/HibernatedDatabasesPanel.tsx',
  'src/components/deployments/WhatsAppInboxPanel.tsx',
  'src/components/integrations/WhatsAppLiveConsole.tsx',
  'src/components/knowledge/KnowledgeBaseDetail.tsx',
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

/** Destructure do próprio `useQuery` que pega `error` (aceita um nível de chaves aninhadas). */
const DESESTRUTURA_ERRO =
  /\{(?:[^{}]|\{[^{}]*\})*\berror\b(?:[^{}]|\{[^{}]*\})*\}\s*=\s*use(?:Infinite)?Query\b/;

/**
 * Leitura observável do erro DA CONSULTA: `isError`, `<QueryErrorState`, `error` tirado do
 * `useQuery` ou `consulta.error`. A palavra "error" solta (de mutation, log, toast) não conta.
 */
function trataErroDeConsulta(conteudo: string): boolean {
  if (/\bisError\b|<QueryErrorState\b/.test(conteudo)) return true;
  if (DESESTRUTURA_ERRO.test(conteudo)) return true;
  return [...conteudo.matchAll(/\bconst\s+(\w+)\s*=\s*use(?:Infinite)?Query\b/g)].some(([, nome]) =>
    new RegExp(`\\b${nome}\\??\\.(?:error|status|failureReason)\\b`).test(conteudo),
  );
}

describe('toda tela com useQuery lê o estado de erro da consulta', () => {
  const candidatos = collectTsxFiles(COMPONENTS_DIR).filter((f) =>
    USA_QUERY.test(readFileSync(f, 'utf-8')),
  );
  const alvo = candidatos.filter((f) => {
    const rel = f.replace(/\\/g, '/');
    const idx = rel.indexOf('src/components/');
    return idx >= 0 && !DIVIDA.has(rel.slice(idx));
  });

  it('a varredura encontra o universo esperado de componentes', () => {
    // Sem este piso, uma varredura quebrada devolveria zero e todos os testes
    // abaixo passariam vazios, dando falsa sensação de cobertura.
    expect(alvo.length).toBeGreaterThan(UNIVERSO_MINIMO);
  });

  it('não há tela lendo apenas os dados da consulta', () => {
    const ofensores = alvo.filter((f) => !trataErroDeConsulta(readFileSync(f, 'utf-8')));
    expect(
      ofensores.map((f) => f.replace(process.cwd(), '').replace(/\\/g, '/')),
      'A consulta pode falhar; leia `isError`/`error` e mostre o aviso antes do conteúdo. ' +
        'A palavra "error" de uma mutation não conta.',
    ).toEqual([]);
  });

  it('a lista de dívida só aponta para arquivos que existem', () => {
    const existentes = new Set(collectTsxFiles(COMPONENTS_DIR).map((f) => f.replace(/\\/g, '/')));
    const sumiram = [...DIVIDA].filter(
      (rel) => !existentes.has(join(process.cwd(), rel).replace(/\\/g, '/')),
    );
    expect(
      sumiram,
      'Arquivo apagado: remova da lista para o guard não mascarar arquivo futuro.',
    ).toEqual([]);
  });

  it('a palavra "error" fora da consulta não aprova uma tela', () => {
    const semLeitura = [
      "const { data } = useQuery({ queryKey: ['x'], queryFn: f });",
      "logger.error('falhou', e);",
      "toast.error('erro');",
      'const m = useMutation({ onError: (error) => notify(error) });',
    ].join('\n');
    expect(trataErroDeConsulta(semLeitura)).toBe(false);

    for (const leitura of [
      'if (isError) return null;',
      'return <QueryErrorState error={e} />;',
      'const { data = {}, error } = useQuery(opts);',
      'const q = useQuery(opts); if (q.error) return null;',
    ]) {
      expect(trataErroDeConsulta(`${semLeitura}\n${leitura}`)).toBe(true);
    }
  });
});

/**
 * Posi??o do aviso de erro: dentro de `.map` o aviso deixa de ser um aviso e
 * vira um selo repetido por linha. Em `WorkflowSchedulerTab` e
 * `WorkflowHandoffVisualizer` o `<QueryErrorState>` nasceu dentro do la??o e,
 * com a lista vazia (que ? o estado normal de uma consulta que falhou), nunca
 * aparecia ? `WorkflowHandoffVisualizer` ainda retornava antes, mostrando
 * "Nenhuma transfer?ncia registrada" para uma falha de rede.
 *
 * A varredura reconstr?i a profundidade de `([{` a partir do `.map(` mais
 * pr?ximo acima do `<QueryErrorState>`: profundidade > 0 na linha do aviso
 * significa que ele est? dentro do la?o.
 */
function dentroDeMap(linhas: string[], linhaQes: number): number {
  let abertura = -1;
  for (let i = linhaQes - 1; i >= 0; i--) {
    if (/\.map\s*\(/.test(linhas[i])) {
      abertura = i;
      break;
    }
  }
  if (abertura < 0) return -1;

  // Fecha o par?nteses do `.map` contando s? par?nteses: contar `{[` d? falso
  // positivo em JSX com texto livre e em `Object.entries(x).map(([k, v]) => ...)`.
  const texto = linhas.slice(abertura).join('\n');
  const chaves = texto.search(/\.map\s*\(/);
  const abre = texto.indexOf('(', chaves);
  if (abre < 0) return -1;
  let prof = 0;
  for (let j = abre; j < texto.length; j++) {
    if (texto[j] === '(') prof++;
    else if (texto[j] === ')') {
      prof--;
      if (prof === 0) {
        const fimLinha = abertura + texto.slice(0, j).split('\n').length - 1;
        return fimLinha > linhaQes ? abertura + 1 : -1;
      }
    }
  }
  return -1;
}

describe('o aviso de erro da consulta aparece uma vez, fora do la?o', () => {
  it('nenhum <QueryErrorState> est? dentro de um `.map`', () => {
    const ofensores: string[] = [];
    for (const arquivo of collectTsxFiles(COMPONENTS_DIR)) {
      const linhas = readFileSync(arquivo, 'utf-8').split(/\r?\n/);
      linhas.forEach((linha, i) => {
        if (!/<QueryErrorState\b/.test(linha) || /^\s*(?:import|\/\/|\*)/.test(linha)) return;
        const mapa = dentroDeMap(linhas, i);
        if (mapa > 0) {
          ofensores.push(
            `${arquivo.replace(process.cwd(), '').replace(/\\/g, '/')}:${i + 1} (map na linha ${mapa})`,
          );
        }
      });
    }
    expect(
      ofensores,
      'O aviso de erro deve ficar acima da lista: dentro do la?o ele some quando a lista est? vazia e repete por linha quando n?o est?.',
    ).toEqual([]);

    // PROVA POSITIVA: o detector reconhece um aviso dentro de um la?o.
    const dentro = [
      'return (',
      '  <div>',
      '    {itens.map((item) => (',
      '      <div key={item.id}>',
      '        <QueryErrorState error={erro} onRetry={recarregar} />',
      '      </div>',
      '    ))}',
      '  </div>',
      ');',
    ];
    expect(dentroDeMap(dentro, 4)).toBe(3);

    // PROVA NEGATIVA: aviso acima do la?o n?o ? ofensor.
    const fora = [
      'return (',
      '  <div>',
      '    <QueryErrorState error={erro} onRetry={recarregar} />',
      '    {itens.map((item) => <div key={item.id} />)}',
      '  </div>',
      ');',
    ];
    expect(dentroDeMap(fora, 2)).toBe(-1);
  });
});
