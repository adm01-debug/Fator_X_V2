import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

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
/**
 * Extrai o corpo de cada `if (algoError)` e o trata inteiro — janela de
 * caracteres cortava o `throw` que vem depois do log e produzia falso positivo.
 */
function errorBranches(src: string): { text: string; startLine: number }[] {
  const out: { text: string; startLine: number }[] = [];
  const re = /if\s*\(\s*\w*[Ee]rror\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    let i = m.index + m[0].length;
    // pula espaÃ§os atÃ© o bloco
    while (i < src.length && /\s/.test(src[i])) i += 1;
    if (src[i] !== '{') {
      // sem chaves: vale atÃ© o fim da instruÃ§Ã£o
      const fim = src.indexOf(';', i);
      out.push({
        text: src.slice(m.index, fim < 0 ? src.length : fim + 1),
        startLine: src.slice(0, m.index).split('\n').length,
      });
      continue;
    }
    let depth = 0;
    for (; i < src.length; i += 1) {
      if (src[i] === '{') depth += 1;
      else if (src[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          i += 1;
          break;
        }
      }
    }
    out.push({
      text: src.slice(m.index, i),
      startLine: src.slice(0, m.index).split('\n').length,
    });
  }
  return out;
}

function serviceFiles(): string[] {
  return readdirSync(SERVICES_DIR)
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    .map((f) => join(SERVICES_DIR, f));
}

describe('services do front não engolem erro de banco', () => {
  const files = serviceFiles();

  it('encontra serviços para inspecionar', () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it('nenhum ramo de erro só loga: precisa lançar ou sair', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const src = readFileSync(file, 'utf-8');
      for (const { text, startLine } of errorBranches(src)) {
        if (text.includes('throw') || text.includes('return')) continue;
        // Isenção explícita: best-effort deliberado declara `// GUARD:` na
        // linha imediatamente acima ou no início do bloco.
        const contexto = src
          .split('\n')
          .slice(Math.max(0, startLine - 2), startLine + 1)
          .join('\n');
        if (contexto.includes('GUARD:') || text.includes('GUARD:')) continue;
        offenders.push(`${file}:${startLine}: ${text.replace(/\s+/g, ' ').slice(0, 110)}`);
      }
    }
    expect(
      offenders,
      'Ramo de erro que só loga transforma falha em sucesso. Lance, ou devolva um valor que a UI trate como erro.',
    ).toEqual([]);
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
  'components/agent-builder/modules/DeployModule.tsx': 2,
  'components/agent-builder/modules/ObservabilityModule.tsx': 3,
  'components/evaluations/EvaluationDatasetsPanel.tsx': 2,
  'components/integrations/MCPServerManager.tsx': 2,
  'components/voice/VoiceWaveform.tsx': 1,
  'contexts/AuthContext.tsx': 1,
  'lib/mcp/mcpClient.ts': 1,
  'lib/mcp/mcpRegistry.ts': 1,
  'lib/tracing/tracingExporters.ts': 2,
  'pages/PentestPage.tsx': 1,
  'pages/SecurityPage.tsx': 1,
  'pages/SyntheticMonitoringPage.tsx': 1,
  'pages/VoiceAgentsPage.tsx': 3,
  'services/credentialVaultService.ts': 1,
  'services/notebookPodcastsService.ts': 1,
  'stores/agentBuilderStore.ts': 3,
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
