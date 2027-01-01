/**
 * Etapa 123 (COST-03): as edge functions tem UMA tabela de preco — `PRICES_PER_1M` em
 * `supabase/functions/_shared/ai-provider.ts`, em USD por 1M tokens.
 *
 * Antes desta etapa havia cinco: a de `ai-provider.ts` (3 modelos), a de `agent-eval-runner`
 * (7), a de `otel-edge` (9, em BRL com cambio fixo), o catalogo de `smart-model-router` (7) e o
 * `DEFAULT_PRICING` do `cost-calculator` (o preco do Sonnet aplicado a qualquer modelo). Nenhum
 * modelo aparecia nas cinco, e a unidade as vezes era BRL.
 *
 * Estes testes leem os arquivos como texto (nao importam Deno) e reprovam se uma tabela local
 * voltar. O teste do `ai-provider.ts` garante que a unica tabela que existe e a unica.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { LLM_PRICE_PER_1M } from '@/lib/llm-price-table.generated';

const RAIZ = resolve(__dirname, '../..');
const FUNCTIONS = join(RAIZ, 'supabase/functions');
const TABELA_UNICA = 'supabase/functions/_shared/ai-provider.ts';

function arquivosTs(dir: string, acc: string[] = []): string[] {
  for (const nome of readdirSync(dir)) {
    if (nome === 'node_modules') continue;
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) arquivosTs(caminho, acc);
    else if (nome.endsWith('.ts')) acc.push(caminho);
  }
  return acc;
}

const rel = (abs: string) => abs.slice(RAIZ.length + 1).replace(/\\/g, '/');

describe('etapa 123 — uma unica tabela de preco nas edges', () => {
  it('so `_shared/ai-provider.ts` declara uma tabela de preco literal', () => {
    // Declaracao de tabela de preco: nome conhecido ou objeto com `input_cost_per_1k` como chave
    // literal (o `cost-calculator` le esse campo do BANCO, por isso nao conta).
    const suspeitos: string[] = [];
    for (const arquivo of arquivosTs(FUNCTIONS)) {
      if (rel(arquivo) === TABELA_UNICA) continue;
      const texto = readFileSync(arquivo, 'utf8');
      const tabelaLocal =
        /(?:const|let|var)\s+(?:PRICES_PER_1M|MODEL_PRICES|LLM_PRICING|DEFAULT_PRICING)\b/.test(
          texto,
        ) ||
        /^\s{2,}'?[\w./-]+'?\s*:\s*\[\s*\d+\.\d+\s*,\s*\d+\.\d+\s*\]\s*,?\s*$/m.test(texto) ||
        /^\s{2,}'?[\w./-]+'?\s*:\s*\{\s*input\s*:\s*\d/m.test(texto);
      if (tabelaLocal) suspeitos.push(rel(arquivo));
    }
    // `DEFAULT_PRICING` do cost-calculator e permitido apenas porque deriva do chute unico.
    expect(suspeitos).toEqual(
      suspeitos.filter((f) => f === 'supabase/functions/cost-calculator/index.ts'),
    );
  });

  it('`cost-calculator` nao traz numero de preco proprio', () => {
    const texto = readFileSync(join(FUNCTIONS, 'cost-calculator/index.ts'), 'utf8');
    // O valor antigo era 0.003 / 0.015 (preco do Sonnet) e cambio 5.75.
    expect(texto).not.toMatch(/input_cost_per_1k:\s*0\.\d/);
    expect(texto).not.toMatch(/output_cost_per_1k:\s*0\.0\d/);
    expect(texto).toMatch(/FALLBACK_PRICE_PER_1M/);
  });

  it('`otel-edge.ts` nao mantem tabela nem converte BRL no calculo', () => {
    const texto = readFileSync(join(FUNCTIONS, '_shared/otel-edge.ts'), 'utf8');
    expect(texto).not.toMatch(/MODEL_PRICES/);
    expect(texto).not.toMatch(/'google\/gemini-2\.5-flash':\s*\[/);
    // estimateLlmCost delega para a tabela unica
    expect(texto).toMatch(/return aiCostUsd\(/);
  });

  it('`agent-eval-runner` nao tem tabela e precifica o modelo que rodou', () => {
    const texto = readFileSync(join(FUNCTIONS, 'agent-eval-runner/index.ts'), 'utf8');
    expect(texto).not.toMatch(/const pricing: Record/);
    // A chamada vai sempre ao DeepSeek Flash: a run grava e precifica esse modelo, nao o do cadastro.
    expect(texto).toMatch(/const model = aiModel\(agent\.model\)/);
    expect(texto).toMatch(/aiCostUsd\(model,/);
    expect(texto).toMatch(/FALLBACK_PRICE_PER_1M/);
  });

  it('`smart-model-router` nao carrega preco no catalogo', () => {
    const texto = readFileSync(join(FUNCTIONS, 'smart-model-router/index.ts'), 'utf8');
    expect(texto).not.toMatch(/input_cost_per_1k\s*:/);
    expect(texto).not.toMatch(/output_cost_per_1k\s*:/);
    expect(texto).toMatch(/inputPricePer1M/);
  });

  it('o front nao tem a quarta tabela de preco (otel-genai)', () => {
    const texto = readFileSync(join(RAIZ, 'src/lib/otel-genai.ts'), 'utf8');
    expect(texto).not.toMatch(/const pricing: Record<\s*string,\s*\{\s*input:\s*number/);
    // A reserva do front vem da tabela GERADA, nunca escrita a mao em otel-genai.
    expect(texto).toMatch(/from '@\/lib\/llm-price-table\.generated'/);
    expect(texto).toMatch(/localCostUsd/);
  });

  it('a tabela gerada do front bate com a fonte unica (rode `node scripts/llm-price-table.mjs`)', () => {
    const fonte = readFileSync(join(RAIZ, TABELA_UNICA), 'utf8');
    const gerada = readFileSync(join(RAIZ, 'src/lib/llm-price-table.generated.ts'), 'utf8');
    const inicio = fonte.indexOf('const PRICES_PER_1M');
    const bloco = fonte.slice(inicio, fonte.indexOf('\n};', inicio));

    const esperado: Record<string, [string, string]> = {};
    for (const linha of bloco.split('\n')) {
      const m = /^\s*'([^']+)':\s*\[\s*([\d.]+)\s*,\s*([\d.]+)\s*\]/.exec(linha);
      if (m) esperado[m[1]] = [m[2], m[3]];
    }
    expect(Object.keys(esperado).length).toBeGreaterThan(10);

    for (const [id, [pu, pc]] of Object.entries(esperado)) {
      const linha = `"${id}": [${Number(pu)}, ${Number(pc)}],`;
      expect(gerada, `tabela gerada divergiu em ${id} — regenere`).toContain(linha);
    }
    const declarados = gerada.match(/^\s*"[^"]+": \[/gm) ?? [];
    expect(declarados.length).toBe(Object.keys(esperado).length);
  });

  it('a tabela unica cobre os modelos que os chamadores usam', async () => {
    const texto = readFileSync(join(RAIZ, TABELA_UNICA), 'utf8');
    for (const id of [
      'deepseek-flash',
      'deepseek/deepseek-chat-v3-0324',
      'deepseek/deepseek-reasoner',
      'anthropic/claude-3.5-haiku',
      'anthropic/claude-haiku-4',
      'anthropic/claude-sonnet-4',
      'anthropic/claude-opus-4',
      'google/gemini-2.5-flash',
      'google/gemini-2.5-pro',
      'openai/gpt-4o',
      'openai/gpt-4o-mini',
      'openai/gpt-5',
      'meta-llama/llama-4',
      // Ids sem prefixo de provedor: e assim que o front e o smart-model-router chamam.
      'claude-sonnet-4',
      'gpt-4o',
      'gemini-2.5-pro',
      'llama-4',
    ]) {
      expect(texto, `falta preco para ${id}`).toContain(`'${id}':`);
    }
  });

  it('Claude 4.5/4.6 usam o preco proprio, nao o da geracao anterior', () => {
    // Herdavam `claude-haiku-4` (20% a menos que o real) e `claude-opus-4` (3x o real).
    expect(LLM_PRICE_PER_1M['claude-haiku-4-5']).toEqual([1, 5]);
    expect(LLM_PRICE_PER_1M['claude-haiku-4-5-20251001']).toEqual([1, 5]);
    expect(LLM_PRICE_PER_1M['claude-sonnet-4-6']).toEqual([3, 15]);
    expect(LLM_PRICE_PER_1M['claude-opus-4-6']).toEqual([5, 25]);
  });

  it('o seletor de modelo do agente mostra o preco da fonte unica, nunca um numero proprio', () => {
    // Antes: o seletor dizia `$0.25/$1.25` para o Haiku 4.5 (a fonte diz 1/5) e `$2.50/$10`
    // para o gpt-4o (a fonte diz 5/15) — quem escolhia modelo lia um custo 4x menor.
    const texto = readFileSync(
      join(RAIZ, 'src/components/agent-builder/modules/BrainModule.tsx'),
      'utf8',
    );
    const inicioAlias = texto.indexOf('const PRICE_KEY');
    const blocoAlias = texto.slice(inicioAlias, texto.indexOf('};', inicioAlias));
    const alias: Record<string, string> = {};
    for (const m of blocoAlias.matchAll(/'([^']+)':\s*'([^']+)'/g)) alias[m[1]] = m[2];

    const inicio = texto.indexOf('const MODELS = [');
    const bloco = texto.slice(inicio, texto.indexOf('\n];', inicio));

    // Nenhum preco escrito a mao nos modelos que a fonte unica cobre. O catalogo HuggingFace
    // tem preco de fornecedor e nao entra nesta tabela.
    const entradas = bloco.split(/\n {2}\{/).slice(1);
    const cobertos = entradas.filter((e) => !e.includes("id: 'huggingface/")).join('\n');
    expect(cobertos).not.toMatch(/\$\d/);
    expect(bloco).toMatch(/descricao\(/);

    const ids = [...bloco.matchAll(/^\s*id: '([^']+)',$/gm)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(5);
    expect(alias['claude-opus-4.6']).toBe('claude-opus-4-6');
    for (const id of ids) {
      // Catalogo HuggingFace tem preco de fornecedor, fora desta tabela.
      if (id.startsWith('huggingface/')) continue;
      expect(LLM_PRICE_PER_1M[alias[id] ?? id], `sem preco para ${id}`).toBeDefined();
    }
  });
});
