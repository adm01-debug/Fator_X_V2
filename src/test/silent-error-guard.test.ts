import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from 'typescript';

/**
 * Guard contra erros engolidos em silêncio nas Edge Functions.
 *
 * Contexto: a ausência total das tabelas `traces`/`spans` passou despercebida
 * por muito tempo porque os inserts de telemetria usavam
 * `.then(() => {}, () => {})` — toda gravação falhava e nenhum sinal chegava
 * ao console. O mesmo padrão escondia falhas na trilha de auditoria e no
 * registro de circuit breakers (onde um painel vazio é lido como "saudável",
 * exatamente o contrário da verdade durante um incidente).
 *
 * A regra NÃO é "proibir best-effort" — operações de telemetria e auditoria
 * devem mesmo continuar não-bloqueantes. A regra é que o handler de erro
 * precise fazer *alguma coisa* observável. Um handler vazio é o que se proíbe.
 */

const FUNCTIONS_DIR = join(process.cwd(), 'supabase', 'functions');
const SERVICES_DIR = join(process.cwd(), 'src', 'services');

function collectTsFiles(dir: string, ext = /\.ts$/): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...collectTsFiles(full, ext));
    } else if (ext.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

/** `.then(..., () => {})` — rejeição descartada sem nenhum efeito. */
const EMPTY_REJECTION_HANDLER = /\.then\([^)]*,\s*\(\s*[^)]*\)\s*=>\s*\{\s*\}\s*\)/;

/** `catch {}` ou `catch (e) {}` — bloco de tratamento literalmente vazio. */
const EMPTY_CATCH_BLOCK = /catch\s*(\([^)]*\))?\s*\{\s*\}/;

/** `catch { /* ignora *\/ }` — descarta a falha do mesmo jeito; o comentário não a registra. */
const CATCH_SO_COMENTARIO =
  /catch\s*(?:\([^)]*\))?\s*\{\s*(?:\/\/[^\n]*\s*|\/\*[\s\S]*?\*\/\s*)+\}/g;

/**
 * Descartes comentados que já existiam em 27/12/2026, por arquivo. O número só pode cair:
 * catch novo registra a falha; quem corrigir um destes baixa ou apaga a linha.
 */
const CATCH_COMENTADO_HERDADO: Record<string, number> = {
  'supabase/functions/_shared/idempotency.ts': 1,
  'supabase/functions/_shared/retry.ts': 1,
  'supabase/functions/_shared/scheduleTarget.ts': 1,
  'supabase/functions/_shared/skills.ts': 1,
  'supabase/functions/agent-conversational-builder/index.ts': 1,
  'supabase/functions/agent-workflow-runner/index.ts': 2,
  'supabase/functions/browser-agent-run/index.ts': 1,
  'supabase/functions/cerebro-query/index.ts': 1,
  'supabase/functions/code-interpreter-execute/index.ts': 1,
  'supabase/functions/datahub-query/index.ts': 2,
  'supabase/functions/doc-parse/index.ts': 1,
  'supabase/functions/dr-orchestrator/index.ts': 1,
  'supabase/functions/eval-judge/index.ts': 1,
  'supabase/functions/llm-gateway/index.ts': 10,
  'supabase/functions/openclaw-proxy/index.ts': 1,
  'supabase/functions/openclaw-webhook/index.ts': 1,
  'supabase/functions/oracle-research/index.ts': 4,
  'supabase/functions/product-mockup/index.ts': 3,
  'supabase/functions/whatsapp-router/index.ts': 1,
  'supabase/functions/whatsapp-webhook/index.ts': 1,
  'supabase/functions/workflow-engine-v2/index.ts': 1,
};

describe('edge functions não engolem erros em silêncio', () => {
  const files = collectTsFiles(FUNCTIONS_DIR);

  it('encontra arquivos para inspecionar', () => {
    // Protege o próprio guard: se a varredura devolvesse zero arquivos (por
    // uma mudança de layout de pastas), os testes abaixo passariam vazios e
    // dariam uma falsa sensação de cobertura.
    expect(files.length).toBeGreaterThan(20);
  });

  it('não usa handler de rejeição vazio em .then()', () => {
    const offenders = files.filter((f) => EMPTY_REJECTION_HANDLER.test(readFileSync(f, 'utf-8')));
    expect(
      offenders,
      'Use um handler que registre a falha (ex.: console.warn) em vez de descartá-la.',
    ).toEqual([]);
  });

  it('não usa bloco catch vazio', () => {
    const offenders = files.filter((f) => EMPTY_CATCH_BLOCK.test(readFileSync(f, 'utf-8')));
    expect(
      offenders,
      'Um catch vazio esconde a causa raiz. Registre o erro, mesmo sem relançá-lo.',
    ).toEqual([]);
  });

  it('não esconde um catch vazio atrás de um comentário', () => {
    expect('catch { /* ignore */ }'.match(CATCH_SO_COMENTARIO)).toHaveLength(1);
    expect('catch (e) {\n  // segue\n}'.match(CATCH_SO_COMENTARIO)).toHaveLength(1);
    expect('catch (e) { /* segue */ console.warn(e); }'.match(CATCH_SO_COMENTARIO)).toBeNull();

    const offenders: string[] = [];
    for (const f of files) {
      const nome = relative(process.cwd(), f).split(sep).join('/');
      const n = (readFileSync(f, 'utf-8').match(CATCH_SO_COMENTARIO) ?? []).length;
      const permitido = CATCH_COMENTADO_HERDADO[nome] ?? 0;
      if (n > permitido) offenders.push(`${nome}: ${n} (permitido ${permitido})`);
    }
    expect(
      offenders,
      'Comentário não é tratamento: registre a falha (ex.: console.warn), mesmo sem relançá-la.',
    ).toEqual([]);
  });
});

/**
 * Segunda superfície: `src/services`. As edge functions já tinham este guard;
 * a camada de serviço do front não tinha nenhum, e é ali que o defeito custa
 * mais caro — uma consulta que falha e devolve `[]`/`0` aparece como "tabela
 * vazia", um número plausível que ninguém questiona.
 *
 * A regra aqui não é "sempre lance": best-effort deliberado é legítimo. O que
 * se proíbe é a forma específica `if (error) logger…` SEM `throw` e SEM um
 * `return` antecipado — em ambos os casos a falha vira sucesso silencioso.
 */
type Ramo = { text: string; startLine: number; soLoga: boolean; simples: boolean };

/** Expressão que lê o erro: `error`, `insertError`, `res.error` — e não `!error` nem `'error'`. */
function leituraDeErro(cond: ts.Node): ts.Node | null {
  if (ts.isPropertyAccessExpression(cond)) return /error$/i.test(cond.name.text) ? cond : null;
  if (ts.isIdentifier(cond)) return /error$/i.test(cond.text) ? cond : null;
  if (ts.isParenthesizedExpression(cond)) return leituraDeErro(cond.expression);
  // `if (error && error.code !== 'X')`, `if (!data || error)`. Comparação não entra aqui:
  // em `t.level === 'error'` ou `span.error === null` não há falha sendo tratada.
  if (
    ts.isBinaryExpression(cond) &&
    (cond.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
      cond.operatorToken.kind === ts.SyntaxKind.BarBarToken)
  ) {
    return leituraDeErro(cond.left) ?? leituraDeErro(cond.right);
  }
  return null;
}

const EH_LOG = /^(?:void\s+)?(?:(?:logger|console)\.\w+|log)\s*\(/;

/**
 * Cada `if` que testa um erro, com o corpo inteiro. A forma por regex só via o identificador
 * simples: `if (alertsRes.error) logger.error(…)`, sem sair, passava com o painel de falhas
 * dizendo "nenhuma falha". Quem devolve o objeto inteiro (`return res`) entregou o erro.
 */
function errorBranches(src: string): Ramo[] {
  const arquivo = ts.createSourceFile('servico.ts', src, ts.ScriptTarget.Latest, true);
  const ramos: Ramo[] = [];
  const devolveInteiro = (no: ts.Node, dono: string): boolean => {
    let fn: ts.Node = no;
    while (fn.parent && !ts.isFunctionLike(fn)) fn = fn.parent;
    return new RegExp(`\\breturn ${dono};`).test(fn.getText(arquivo));
  };
  const visitar = (no: ts.Node): void => {
    if (ts.isIfStatement(no)) {
      const lido = leituraDeErro(no.expression);
      const dono =
        lido && ts.isPropertyAccessExpression(lido) && ts.isIdentifier(lido.expression)
          ? lido.expression.text
          : null;
      if (lido && !(dono && devolveInteiro(no, dono))) {
        const corpo = no.thenStatement;
        const instrucoes = ts.isBlock(corpo) ? [...corpo.statements] : [corpo];
        ramos.push({
          text: `if (${no.expression.getText(arquivo)}) ${corpo.getText(arquivo)}`,
          startLine: arquivo.getLineAndCharacterOfPosition(no.getStart(arquivo)).line + 1,
          soLoga: instrucoes.every((i) => EH_LOG.test(i.getText(arquivo))),
          simples: ts.isIdentifier(no.expression),
        });
      }
    }
    ts.forEachChild(no, visitar);
  };
  visitar(arquivo);
  return ramos;
}

/** Ramos que transformam a falha em sucesso: não lançam, não saem e não se declaram best-effort. */
function ramosQueEngolem(src: string): Ramo[] {
  const linhas = src.split('\n');
  return errorBranches(src).filter(({ text, startLine, soLoga, simples }) => {
    if (/\b(?:throw|return)\b/.test(text)) return false;
    // `if (error)` sem sair reprova com qualquer corpo; nas formas compostas, só o que apenas loga
    // (um corpo que tenta de novo ou acumula o erro está tratando).
    if (!simples && !soLoga) return false;
    // Isenção explícita: best-effort deliberado declara `// GUARD:` na linha imediatamente
    // acima ou no início do bloco.
    const contexto = linhas.slice(Math.max(0, startLine - 2), startLine + 1).join('\n');
    return !contexto.includes('GUARD:') && !text.includes('GUARD:');
  });
}

/** Recursivo: serviço movido para uma subpasta continua sob o guard. */
function serviceFiles(): string[] {
  return collectTsFiles(SERVICES_DIR).filter((f) => !f.endsWith('.test.ts'));
}

describe('services do front não engolem erro de banco', () => {
  const files = serviceFiles();

  it('encontra serviços para inspecionar', () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it('nenhum ramo de erro só loga: precisa lançar ou sair', () => {
    const offenders: string[] = [];
    for (const file of files) {
      for (const { text, startLine } of ramosQueEngolem(readFileSync(file, 'utf-8'))) {
        offenders.push(`${file}:${startLine}: ${text.replace(/\s+/g, ' ').slice(0, 110)}`);
      }
    }
    expect(
      offenders,
      'Ramo de erro que só loga transforma falha em sucesso. Lance, ou devolva um valor que a UI trate como erro.',
    ).toEqual([]);
  });

  it('reconhece as formas em que o erro é engolido, e só elas', () => {
    const engole = [
      "if (error) logger.error('x');",
      "if (alertsRes.error)\n  logger.error('x', { e: alertsRes.error.message });",
      "if (error && error.code !== 'PGRST116') { console.error(error); }",
      "if (!data || error) { logger.warn('x'); }",
    ];
    for (const fonte of engole) expect(ramosQueEngolem(fonte), fonte).toHaveLength(1);

    const trata = [
      'if (res.error) { logger.error(res.error); throw res.error; }',
      'if (error) return [];',
      "if (!error) logger.info('ok');",
      "if (t.level === 'error') logger.info('conta');",
      "// GUARD: best-effort\nif (res.error) logger.warn('x');",
      'if (res.error) { res = await tentarDeNovo(); }',
      "async function f() { const p = await q(); if (p.error) logger.error('x'); return p; }",
    ];
    for (const fonte of trata) expect(ramosQueEngolem(fonte), fonte).toEqual([]);
  });
});

/**
 * Todo o `src` (componentes, páginas, hooks, stores, libs), incluindo a forma
 * que os guards acima não viam: o `error` que nem é desestruturado.
 */
function srcFiles(dir: string): string[] {
  return collectTsFiles(dir, /\.tsx?$/).filter(
    (f) => !/[\\/](test|__tests__)[\\/]|\.(test|spec)\./.test(f),
  );
}

/** `.catch(() => {})` / `.then(..., () => undefined)` — falha descartada. */
const SWALLOW =
  /(\.catch\(\s*|\.then\([^)]*,\s*)(\(\s*\w*\s*\)|\w+)\s*=>\s*(\{\s*\}|undefined)\s*\)/g;

/** `await supabase…` como instrução solta: o `{ error }` devolvido é jogado fora. */
const DISCARDED_RESULT =
  /(^|[;{}][ \t]*\r?\n)[ \t]*await\s+supabase\w*\s*(\(|\.\s*(from|rpc|storage|functions)\b)/g;

/**
 * Dívida que já existia quando o guard nasceu. Catraca: nenhum arquivo passa do
 * número daqui e arquivo novo parte de zero. Corrigiu um ponto? Baixe o número.
 */
const DEBT: Record<string, number> = {
  'components/evaluations/EvaluationDatasetsPanel.tsx': 2,
  'components/voice/VoiceWaveform.tsx': 1,
  'contexts/AuthContext.tsx': 1,
  'lib/mcp/mcpClient.ts': 1,
  'pages/AgentOrchestrationPage.tsx': 1,
  'pages/PentestPage.tsx': 1,
  'pages/SecurityPage.tsx': 1,
  'pages/SyntheticMonitoringPage.tsx': 1,
  'pages/VoiceAgentsPage.tsx': 3,
  'services/credentialVaultService.ts': 1,
  'services/notebookPodcastsService.ts': 1,
  'stores/agentBuilderStore.ts': 2,
};

describe('src não engole erro em silêncio (catraca)', () => {
  const root = join(process.cwd(), 'src');
  const files = srcFiles(root);

  it('encontra arquivos para inspecionar', () => {
    expect(files.length).toBeGreaterThan(300);
  });

  it('reconhece as duas formas que proíbe', () => {
    expect('x().catch(() => {});').toMatch(new RegExp(SWALLOW.source));
    expect("{\n  await supabaseExternal.from('agents').insert(row);").toMatch(
      new RegExp(DISCARDED_RESULT.source),
    );
    expect("{\n  const { error } = await supabaseExternal.from('agents').insert(row);").not.toMatch(
      new RegExp(DISCARDED_RESULT.source),
    );
  });

  it('não há catch vazio nem handler de rejeição vazio em .then()', () => {
    const offenders = files.filter((f) => {
      const src = readFileSync(f, 'utf-8');
      return EMPTY_CATCH_BLOCK.test(src) || EMPTY_REJECTION_HANDLER.test(src);
    });
    expect(offenders).toEqual([]);
  });

  it('nenhum arquivo ganha erro descartado novo', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const src = readFileSync(file, 'utf-8');
      const found = (src.match(SWALLOW)?.length ?? 0) + (src.match(DISCARDED_RESULT)?.length ?? 0);
      const key = relative(root, file).split(sep).join('/');
      if (found > (DEBT[key] ?? 0)) offenders.push(`${key}: ${found} (teto ${DEBT[key] ?? 0})`);
    }
    expect(
      offenders,
      'Leia o `error` devolvido pelo supabase e trate a rejeição (log ou aviso na tela).',
    ).toEqual([]);
  });
});
