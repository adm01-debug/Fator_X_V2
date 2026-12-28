import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { RAIL_IDS, DEFAULT_RULES } from '@/lib/validations/guardrailPolicy';

/**
 * Etapas 173 e 174 do `docs/qa/04-PLANO.md` (item D-06 do inventário de regras).
 *
 * O ANTES, medido na `main`: existia um editor completo de guardrails por agente —
 * valida com zod, grava e relê de `guardrail_policies` — e o motor ignorava tudo.
 * `grep -c "guardrail_policies" supabase/functions/guardrails-engine/index.ts` → 0.
 * `agent_id` aparecia uma única vez no arquivo, na declaração do schema, e nunca era
 * destruturado. Thresholds eram literais (`matches.length >= 2` → block) e o
 * `confidence` devolvido era constante com aparência de medição. `log_only` não
 * existia: rail configurado como "só registrar" bloqueava igual.
 *
 * A function é módulo Deno (importa de `deno.land` e `esm.sh`) e não importa sob
 * Vitest, então o contrato é verificado sobre o texto do arquivo — padrão que o
 * repositório já usa em `src/test/embedding-dimension-contract.test.ts`.
 *
 * Armadilha que o plano aponta e este arquivo respeita: NÃO asserte sobre o texto
 * das expressões regulares de injeção. Elas podem mudar, e um teste amarrado nelas
 * é atrito puro.
 */
const CAMINHO = 'supabase/functions/guardrails-engine/index.ts';

function lerMotor(): string {
  return readFileSync(resolve(process.cwd(), CAMINHO), 'utf-8');
}
function semComentario(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

describe('guardrails-engine — a policy salva chega ao motor', () => {
  it('o motor lê guardrail_policies', () => {
    expect(semComentario(lerMotor()), 'o motor voltou a ignorar a tabela de policies').toMatch(
      /from\(\s*'guardrail_policies'\s*\)/,
    );
  });

  it('agent_id é usado, não só declarado no schema', () => {
    const src = semComentario(lerMotor());
    const ocorrencias = src.match(/agent_id/g) ?? [];
    // Antes era exatamente 1 (a linha do schema zod). Agora tem de ser usado.
    expect(
      ocorrencias.length,
      'agent_id voltou a aparecer só na declaração do schema',
    ).toBeGreaterThan(1);
    expect(src, 'agent_id não é destruturado do corpo').toMatch(
      /const \{[^}]*agent_id[^}]*\} = parsed\.data/,
    );
  });

  it('a decisão compara pontuação com o threshold da regra', () => {
    const src = semComentario(lerMotor());
    expect(src, 'a comparação com o threshold saiu do motor').toMatch(
      /score\s*>=\s*regra\.threshold/,
    );
    // E a ação vem da regra do usuário, não de constante.
    expect(src).toMatch(/action:\s*disparou\s*\?\s*regra\.action/);
  });

  it('log_only existe no motor e não escala a decisão', () => {
    const src = semComentario(lerMotor());
    expect(src, 'log_only voltou a não existir no motor').toMatch(/'log_only'/);
    // A ação agregada só pode escalar por block ou warn.
    const agregada = src.match(/const overallAction = [^;]+;/)?.[0] ?? '';
    expect(agregada, 'ação agregada não encontrada').toBeTruthy();
    expect(agregada, 'log_only voltou a escalar a decisão').not.toMatch(/log_only/);
  });

  it('o confidence literal deu lugar a pontuação medida', () => {
    const src = semComentario(lerMotor());
    expect(src, 'o confidence constante voltou').not.toMatch(/confidence:\s*0\.(95|7|1)\b/);
    expect(src).toMatch(/score:/);
  });

  // ── Controles positivos: paridade front ↔ edge ──

  it('os rails do front são exatamente os que o motor anuncia em get_config', () => {
    const src = lerMotor();
    const bloco = src.match(/rails:\s*\[([^\]]+)\]/)?.[1] ?? '';
    const doMotor = [...bloco.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(doMotor, 'get_config não encontrado').not.toHaveLength(0);
    expect([...doMotor].sort()).toEqual([...RAIL_IDS].sort());
  });

  it('os DEFAULT_RULES replicados no Deno são iguais aos do front', () => {
    // O plano manda replicar o valor E travar a divergência no CI: já houve, neste
    // repositório, constante duplicada que divergiu (tabelas de preço de token,
    // modelos de decaimento de conhecimento).
    const src = lerMotor();
    const bloco = src.match(/const DEFAULT_RULES: GuardrailRule\[\] = \[([\s\S]*?)\n\];/)?.[1];
    expect(bloco, 'DEFAULT_RULES não encontrado no motor').toBeTruthy();
    const doMotor = [
      ...(bloco as string).matchAll(
        /rail:\s*'([a-z_]+)'[^}]*?layer:\s*'(\w+)'[^}]*?enabled:\s*(true|false)[^}]*?threshold:\s*([0-9.]+)[^}]*?action:\s*'(\w+)'/g,
      ),
    ].map((m) => ({
      rail: m[1],
      layer: m[2],
      enabled: m[3] === 'true',
      threshold: Number(m[4]),
      action: m[5],
    }));
    expect(doMotor, 'não deu para ler os defaults do motor').toHaveLength(DEFAULT_RULES.length);
    expect(doMotor).toEqual(
      DEFAULT_RULES.map((r) => ({
        rail: r.rail,
        layer: r.layer,
        enabled: r.enabled,
        threshold: r.threshold,
        action: r.action,
      })),
    );
  });

  it('o workspace não é aceito do corpo do pedido', () => {
    const src = semComentario(lerMotor());
    // O atalho que o passo 6 do plano proíbe: receber as regras (ou o workspace)
    // do cliente deixaria qualquer um desligar o próprio guardrail.
    expect(src, 'workspace_id passou a vir do corpo').not.toMatch(
      /workspace_id:\s*z\.|workspace_id\s*\}\s*=\s*parsed\.data/,
    );
    expect(src, 'as regras passaram a vir do corpo').not.toMatch(/rules:\s*z\.array/);
  });
});

describe('etapa 175 — o front nao manda campo que o motor descarta', () => {
  function ler(rel: string): string {
    return readFileSync(resolve(process.cwd(), rel), 'utf-8');
  }

  it('o schema de entrada e .strict(), entao campo fora do contrato e 400', () => {
    const src = semComentario(lerMotor());
    const inicio = src.indexOf('const GuardrailInput = z');
    expect(inicio, 'GuardrailInput nao encontrado').toBeGreaterThan(-1);
    const fim = src.indexOf('type RailId', inicio);
    const decl = src.slice(inicio, fim === -1 ? inicio + 400 : fim);
    expect(decl, 'o schema voltou a descartar chave desconhecida em silencio').toContain(
      '.strict()',
    );
    expect(decl, 'o schema perdeu o agent_id').toContain('agent_id');
  });

  it('o editor de policy nao manda rails e manda agent_id', () => {
    const src = ler('src/components/agent-builder/GuardrailsPolicyEditor.tsx');
    const chamada = src.slice(src.indexOf('invokeGuardrailsEngine('));
    const corpo = chamada.slice(0, chamada.indexOf('})'));
    expect(corpo, 'o editor voltou a mandar rails, que o motor ignora').not.toMatch(/\brails\s*:/);
    expect(corpo, 'o editor nao manda agent_id — o teste rodaria com os defaults').toMatch(
      /agent_id/,
    );
  });

  it('o console de teste so aceita a policy de um agente real', () => {
    const src = ler('src/components/agent-builder/GuardrailsConfig.tsx');
    expect(src, 'GuardrailsConfig perdeu a prop agentId').toMatch(
      /agentId\?:\s*string\s*\|\s*null/,
    );
    expect(src).toMatch(/agent_id:\s*agentId/);
  });
});
describe('etapa 176: get_config nao mente sobre o que o motor faz', () => {
  const src = () => lerMotor();
  const blocoGetConfig = () => {
    const s = src();
    const inicio = s.indexOf("action === 'get_config'");
    return inicio === -1 ? '' : s.slice(inicio, inicio + 1400);
  };

  it('devolve a policy efetiva separada do catalogo', () => {
    const b = blocoGetConfig();
    expect(b, 'get_config sumiu do motor').not.toHaveLength(0);
    expect(b, 'get_config nao devolve a policy efetiva').toContain('effective_rules');
    expect(b, 'get_config nao separa o catalogo do que sera aplicado').toContain('catalog');
    expect(b, 'get_config nao le a policy do agente').toContain('lerRegras');
  });

  it('nao anuncia camada nem nivel que o motor nao implementa', () => {
    const b = blocoGetConfig();
    // `dialog` e `runtime` foram previstos no cabecalho e nunca implementados;
    // a lista de niveis nunca foi lida em lugar nenhum do arquivo.
    expect(b, 'get_config voltou a anunciar camada nao implementada').not.toMatch(
      /'(dialog|runtime)'/,
    );
    expect(b, 'get_config voltou a anunciar a lista de niveis, que nao e lida').not.toMatch(
      /^\s*levels\s*:/m,
    );
  });

  it('o cabecalho nao promete 4 camadas', () => {
    expect(src(), 'cabecalho voltou a prometer 4-layer defense-in-depth').not.toContain(
      '4-layer defense-in-depth',
    );
  });

  it('o subtitulo do modulo nao afirma que a policy e aplicada', () => {
    const modulo = readFileSync(
      resolve(process.cwd(), 'src/components/agent-builder/modules/GuardrailsModule.tsx'),
      'utf8',
    );
    // So passa a ser verdade na etapa 177; ate la o texto tem que dizer que nao.
    expect(modulo, 'o subtitulo voltou a afirmar que a policy e aplicada').not.toMatch(
      /aplicados? via guardrails-engine/,
    );
  });
});
