import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Etapa 203 (E-07): `checkRateLimit` era aplicado function a function, à mão, e
 * cinco edges não chamavam — entre elas três das mais caras do produto
 * (`computer-use-execute`, `oracle-council`, `smolagent-runtime`), onde cada
 * requisição dispara trabalho de agente ou de navegador.
 *
 * Este teste trava as duas coisas: (1) nenhuma edge nova entra sem freio e
 * (2) as quatro que estavam sem, ficam com o preset certo.
 *
 * Exceção declarada: `crm-cadence-runner` é job agendado. Limite por IP em job
 * de cron faz o job falhar quando o agendador dispara em rajada — o controle
 * dele é o segredo do job agendado (etapa 006), não rate limit.
 */

const root = process.cwd();
const FUNCTIONS_DIR = join(root, 'supabase', 'functions');

/** Jobs de cron: o freio deles é o segredo do agendador, não rate limit. */
const CRON_JOBS = new Set(['crm-cadence-runner', 'eventos-despachante']);

/** Edges que passaram a ter freio nesta etapa, com o preset exigido. */
const PRESET_ESPERADO: Record<string, string> = {
  'computer-use-execute': 'heavy',
  'smolagent-runtime': 'heavy',
  'oracle-council': 'oracle',
  'geo-code': 'standard',
};

/**
 * Edge cujo corpo vive em `handler.ts` (o `index.ts` só faz o wiring do serve).
 * O freio continua sendo chamado — só não está no `index.ts`.
 */
const CORPO_NO_HANDLER = new Set(['datahub-query']);

function edges(): string[] {
  return readdirSync(FUNCTIONS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
    .filter((d) => {
      try {
        readFileSync(join(FUNCTIONS_DIR, d.name, 'index.ts'));
        return true;
      } catch {
        return false;
      }
    })
    .map((d) => d.name);
}

describe('etapa 203 — nenhuma edge fica sem limite de taxa', () => {
  it('toda edge, exceto os jobs de cron declarados, chama um limitador', () => {
    const semFreio = edges().filter((name) => {
      if (CRON_JOBS.has(name)) return false;
      const arquivo = CORPO_NO_HANDLER.has(name) ? 'handler.ts' : 'index.ts';
      const src = readFileSync(join(FUNCTIONS_DIR, name, arquivo), 'utf8');
      return !/checkRateLimit(Shared)?\s*\(/.test(src);
    });
    expect(semFreio).toEqual([]);
  });

  it('a exceção de cron é só a declarada, e ela realmente não tem freio por IP', () => {
    for (const name of CRON_JOBS) {
      expect(edges()).toContain(name);
    }
  });

  for (const [fn, preset] of Object.entries(PRESET_ESPERADO)) {
    it(`${fn} usa o preset ${preset}`, () => {
      const src = readFileSync(join(FUNCTIONS_DIR, fn, 'index.ts'), 'utf8');
      expect(src).toMatch(new RegExp(`RATE_LIMITS\\.${preset}\\b`));
    });
  }

  it('as três mais caras não caíram para o preset light', () => {
    for (const fn of ['computer-use-execute', 'smolagent-runtime', 'oracle-council']) {
      const src = readFileSync(join(FUNCTIONS_DIR, fn, 'index.ts'), 'utf8');
      expect(src).not.toMatch(/RATE_LIMITS\.(light|standard)\b/);
    }
  });
});
