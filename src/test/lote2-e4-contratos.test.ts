/**
 * Contratos das edges: teste offline que a CI não rodava (B1-A10), ação do DataHub que não existe
 * (E02-DQ-11), corpo de workspace que não pode voltar como reserva (A1-076) e opções aceitas e
 * ignoradas (E04-HF-7, E01-AER-04).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { carregar, simularDeno } from './lote2-e2-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e2-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e2-suporte')).modZod);
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({ timingSafeEqual: () => true })); // prettier-ignore

const EDGES = join(process.cwd(), 'supabase/functions');
const ler = (arquivo: string) => readFileSync(join(EDGES, arquivo), 'utf8');
const arquivos = readdirSync(EDGES, { recursive: true, encoding: 'utf8' })
  .map((f) => relative('.', f))
  .filter((f) => f.endsWith('.ts'));

describe('testes Deno', () => {
  it('todo teste offline entra no arquivo que a CI roda', () => {
    const naCi = ler('_shared/contract-schemas_test.ts');
    const esquecidos = arquivos
      .filter((f) => /(_test|\.test)\.ts$/.test(f))
      // O primeiro é o próprio agregador; o segundo chama as edges publicadas e tem etapa própria.
      .filter((f) => !/_shared\/(contract-schemas|edge-contract)_test\.ts$/.test(f))
      .filter((f) => {
        const caminho = f.startsWith('_shared/') ? f.replace('_shared/', './') : `../${f}`;
        return !naCi.includes(`import '${caminho}';`);
      });
    expect(esquecidos).toEqual([]);
  });
});

describe('workspace_id do corpo', () => {
  it('nunca é reserva de quem não provou filiação', () => {
    const infratores = arquivos.filter((f) => {
      const codigo = ler(f).replace(/\/\/.*$/gm, '');
      return /(\|\||\?\?)\s*(body\.|parsed\.|corpo\.)?workspace_id\b/.test(codigo);
    });
    expect(infratores).toEqual([]);
  });
});

describe('cotação do dólar', () => {
  it('é a mesma nas edges e na interface', async () => {
    const { USD_TO_BRL } = await import('../lib/llmPricing');
    const { getExchangeRate } = await import('../services/costCalculatorService');
    const edges = await carregar('_shared/cambio.ts');
    expect(edges.USD_TO_BRL).toBe(USD_TO_BRL);
    expect(getExchangeRate()).toBe(USD_TO_BRL);
  });
});

describe('contratos', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- módulo Deno, fora do tsc do app.
  let c: any;
  beforeAll(async () => {
    simularDeno();
    c = await carregar('_shared/contracts.ts');
  });
  const ID = '11111111-1111-4111-8111-111111111111';
  const aceita = (contrato: string, corpo: object, versao = 'v1') =>
    c[contrato][versao].safeParse(corpo).success as boolean;

  it('as ações do DataHub são as que a edge trata', () => {
    const tratadas = new Set(
      [...ler('datahub-query/index.ts').matchAll(/action === '([a-z_]+)'/g)].map((m) => m[1]),
    );
    expect([...c.ACOES_DO_DATAHUB].sort()).toEqual([...tratadas].sort());
    expect(aceita('DatahubQueryContracts', { action: 'custom_query' })).toBe(false);
    expect(aceita('DatahubQueryContracts', { action: 'query_entity' })).toBe(true);
  });

  it('avaliação exige dataset e agente em uuid', () => {
    expect(aceita('AgentEvalRunnerContracts', { agent_id: ID })).toBe(false);
    expect(aceita('AgentEvalRunnerContracts', { agent_id: ID, dataset_id: 'x' })).toBe(false);
    expect(aceita('AgentEvalRunnerContracts', { agent_id: ID, dataset_id: ID })).toBe(true);
  });

  it('fine-tuning recusa fonte e tarefa que ninguém monta', () => {
    const preparar = (dataset_config: object) =>
      aceita('HfAutotrainContracts', { action: 'prepare_dataset', dataset_config });
    expect(preparar({ source: 'test_cases' })).toBe(false);
    expect(preparar({ task_type: 'embedding' })).toBe(false);
    expect(preparar({ source: 'traces', task_type: 'text-classification' })).toBe(true);
  });

  it('a busca no conhecimento aceita coleções, quantidade e similaridade mínima', () => {
    const corpo = { query: 'prazo', collection_ids: [ID], top_k: 5, threshold: 0.7 };
    expect(aceita('CerebroQueryContracts', corpo, 'v2')).toBe(true);
  });
});
