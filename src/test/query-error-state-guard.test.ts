import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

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
 * exige que o arquivo **leia** o erro de cada consulta em algum ponto observável.
 *
 * A leitura é por consulta e por AST: procurar a palavra `error` solta no arquivo
 * aprovava a tela pelo `onError: (error)` de uma mutation, pelo `const { data, error }`
 * de dentro da `queryFn` ou por um literal `'error'` — com a consulta sem tratamento.
 */

const COMPONENTS_DIR = join(process.cwd(), 'src', 'components');

/**
 * Órfãos do inventário §3.1: componentes sem importador. Ligá-los ao guard
 * exigiria corrigir código que ninguém renderiza. Qualquer nome novo nesta
 * lista é sinal de que alguém está contornando o guard em vez de tratar a tela.
 */
const ORFAOS = new Set([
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

const USA_QUERY = /\buse(?:Infinite)?Query\s*[<(]/;

/** Campos do resultado do react-query que contam como leitura do estado de erro. */
const SINAIS_DE_ERRO = new Set([
  'error',
  'isError',
  'isLoadingError',
  'isRefetchError',
  'failureReason',
  'status',
]);

/**
 * Dívida congelada em 27/12/2026: consultas cujo erro a tela não lê, por arquivo. O número
 * só pode cair. Arquivo novo entra com zero; corrigiu uma tela, baixe ou apague a linha.
 */
const DIVIDA: Record<string, number> = {
  'src/components/agent-builder/HandoffPanel.tsx': 1,
  'src/components/agent-builder/modules/ObservabilityModule.tsx': 1,
  'src/components/agent-builder/modules/SkillsModule.tsx': 1,
  'src/components/agents/RecentCurationsPanel.tsx': 1,
  'src/components/agents/TemplateLinkedSkillsPanel.tsx': 3,
  'src/components/agents/detail/AgentRichMetrics.tsx': 3,
  'src/components/agents/wizard/quickSteps/StepQuickSkills.tsx': 1,
  'src/components/billing/CostOptimizationPanel.tsx': 2,
  'src/components/crm/CadenceStepsEditor.tsx': 1,
  'src/components/crm/CadencesPanel.tsx': 2,
  'src/components/crm/CrmEventAutomationPanel.tsx': 3,
  'src/components/crm/DealDialog.tsx': 2,
  'src/components/datahub/HibernatedDatabasesPanel.tsx': 1,
  'src/components/deployments/WhatsAppInboxPanel.tsx': 2,
  'src/components/evaluations/EvaluationDatasetsPanel.tsx': 1,
  'src/components/evaluations/RAGASMetricsPanel.tsx': 1,
  'src/components/integrations/WhatsAppWebhookPanel.tsx': 2,
  'src/components/knowledge/KnowledgeBaseDetail.tsx': 3,
  'src/components/oracle/OracleAnalyticsPanel.tsx': 1,
  'src/components/prompts/CreateExperimentDialog.tsx': 1,
  'src/components/routing/RoutingEventsMonitor.tsx': 1,
  'src/components/security/AccessControlPanel.tsx': 2,
  'src/components/security/GuardrailPolicies.tsx': 1,
  'src/components/shared/CommandPalette.tsx': 3,
  'src/components/shared/WorkspaceSwitcher.tsx': 1,
  'src/components/skills/SkillAutoRecommendationsPanel.tsx': 2,
  'src/components/skills/SkillPromptSimulator.tsx': 2,
  'src/components/slack/SlackDlqPanel.tsx': 1,
  'src/components/slack/SlackHealthCard.tsx': 1,
  'src/components/super-cerebro/TemporalGraphTab.tsx': 1,
};

/** Linhas das consultas (`useQuery`/`useInfiniteQuery`) cujo erro o arquivo não lê. */
function consultasSemErro(conteudo: string, nome = 'tela.tsx'): number[] {
  const arquivo = ts.createSourceFile(nome, conteudo, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const linhaDe = (no: ts.Node) => arquivo.getLineAndCharacterOfPosition(no.getStart(arquivo)).line + 1;
  const semErro: number[] = [];
  // Resultado guardado inteiro (`const q = useQuery(…)`): decide-se pelo uso de `q` adiante.
  const guardadas: { id: string; linha: number; le: boolean }[] = [];
  const leNoDestructure = (padrao: ts.ObjectBindingPattern) =>
    padrao.elements.some(
      (e) => Boolean(e.dotDotDotToken) || SINAIS_DE_ERRO.has((e.propertyName ?? e.name).getText(arquivo)),
    );

  const acharConsultas = (no: ts.Node): void => {
    if (
      ts.isCallExpression(no) &&
      ts.isIdentifier(no.expression) &&
      /^use(?:Infinite)?Query$/.test(no.expression.text)
    ) {
      let pai = no.parent;
      while (ts.isAsExpression(pai) || ts.isParenthesizedExpression(pai)) pai = pai.parent;
      if (ts.isVariableDeclaration(pai) && ts.isObjectBindingPattern(pai.name)) {
        if (!leNoDestructure(pai.name)) semErro.push(linhaDe(no));
      } else if (ts.isVariableDeclaration(pai) && ts.isIdentifier(pai.name)) {
        guardadas.push({ id: pai.name.text, linha: linhaDe(no), le: false });
      } else if (ts.isPropertyAccessExpression(pai) && !SINAIS_DE_ERRO.has(pai.name.text)) {
        semErro.push(linhaDe(no));
      }
      // Devolvida inteira (`return useQuery(…)`): quem chama é que lê o erro.
    }
    ts.forEachChild(no, acharConsultas);
  };
  acharConsultas(arquivo);

  const acharUsos = (no: ts.Node): void => {
    if (ts.isIdentifier(no)) {
      const pai = no.parent;
      for (const g of guardadas.filter((c) => c.id === no.text)) {
        if (ts.isPropertyAccessExpression(pai)) {
          if (pai.expression === no && SINAIS_DE_ERRO.has(pai.name.text)) g.le = true;
        } else if (ts.isVariableDeclaration(pai) && pai.initializer === no) {
          if (ts.isObjectBindingPattern(pai.name) && leNoDestructure(pai.name)) g.le = true;
        } else if (
          !ts.isVariableDeclaration(pai) &&
          !ts.isBindingElement(pai) &&
          !ts.isJsxAttribute(pai) &&
          !(ts.isPropertyAssignment(pai) && pai.name === no)
        ) {
          // Entregue inteira a outro componente ou função.
          g.le = true;
        }
      }
    }
    ts.forEachChild(no, acharUsos);
  };
  acharUsos(arquivo);
  return [...semErro, ...guardadas.filter((g) => !g.le).map((g) => g.linha)].sort((x, y) => x - y);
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

  it('não há consulta nova com o erro ignorado', () => {
    const ofensores: string[] = [];
    for (const f of alvo) {
      const rel = f.replace(/\\/g, '/');
      const nome = rel.slice(rel.indexOf('src/components/'));
      const linhas = consultasSemErro(readFileSync(f, 'utf-8'), nome);
      if (linhas.length > (DIVIDA[nome] ?? 0)) {
        ofensores.push(`${nome}:${linhas.join(',')} (${linhas.length}, permitido ${DIVIDA[nome] ?? 0})`);
      }
    }
    expect(
      ofensores,
      'A consulta pode falhar; leia `isError`/`error` dela e mostre o aviso antes do conteúdo. ' +
        'Se a falha for intencionalmente tolerada, registre a exceção em ORFAOS com justificativa.',
    ).toEqual([]);
  });

  it('a dívida congelada só cita arquivo que existe', () => {
    const existentes = new Set(alvo.map((f) => f.replace(/\\/g, '/')));
    const sumiram = Object.keys(DIVIDA).filter(
      (rel) => !existentes.has(join(process.cwd(), rel).replace(/\\/g, '/')),
    );
    expect(sumiram, 'Arquivo apagado ou movido: tire a linha de DIVIDA.').toEqual([]);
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
    // Prova negativa: um arquivo que só registra o erro não trata a consulta.
    const soLog = [
      "const { data } = useQuery({ queryKey: ['x'], queryFn: f });",
      "logger.error('falhou', e);",
      "toast.error('erro');",
      'console.error(e);',
    ].join('\n');
    expect(consultasSemErro(soLog)).toEqual([1]);

    expect(consultasSemErro(soLog.replace('{ data }', '{ data, error }'))).toEqual([]);
    expect(consultasSemErro(soLog.replace('{ data }', '{ data, isError: falhou }'))).toEqual([]);
    expect(consultasSemErro(soLog.replace('{ data }', 'q') + '\nif (q.isError) sair();')).toEqual([]);
    expect(consultasSemErro(soLog.replace('{ data }', 'q') + '\nconst { error } = q;')).toEqual([]);
  });

  it('erro de mutation, de dentro da queryFn ou de literal não aprova a consulta', () => {
    const tela = [
      'const lista = useQuery({',
      "  queryKey: ['x'],",
      "  queryFn: async () => { const { data, error } = await db.from('x').select('*'); return data ?? error; },",
      '});',
      'const salvar = useMutation({ mutationFn: f, onError: (error: Error) => avisar(error) });',
      "const FALHOU = ['error', 'cancelled'];",
      'const linhas = lista.data ?? [];',
    ].join('\n');
    expect(consultasSemErro(tela)).toEqual([1]);
    // O erro de UMA consulta não cobre a vizinha.
    expect(consultasSemErro(`${tela}\nconst { data, error } = useQuery({ queryKey: ['y'] });`)).toEqual([1]);
    expect(consultasSemErro(`${tela}\nif (lista.error) sair();`)).toEqual([]);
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
