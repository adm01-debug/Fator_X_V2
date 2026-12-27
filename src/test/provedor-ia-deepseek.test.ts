/**
 * O chat das edges vai ao DeepSeek, só no Flash e com o raciocínio desligado (decisão do dono:
 * o Pro/reasoner é proibido por custo, e o raciocínio vem ligado e é cobrado como saída).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AI_API_KEY_ENV,
  AI_CHAT_COMPLETIONS_URL,
  AI_CHAT_DEFAULTS,
  aiCostUsd,
  aiModel,
  registrarConsumoLlm,
} from '../../supabase/functions/_shared/ai-provider';

const FUNCTIONS = join(process.cwd(), 'supabase/functions');
const DEFAULTS = { model: 'deepseek-flash', thinking: { type: 'disabled' } };

function fontes(dir = FUNCTIONS, acc: string[] = []): string[] {
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) fontes(caminho, acc);
    else if (nome.endsWith('.ts') && !nome.endsWith('_test.ts')) acc.push(caminho);
  }
  return acc;
}
const rel = (p: string) => p.slice(FUNCTIONS.length + 1).replace(/\\/g, '/');

afterEach(() => vi.unstubAllGlobals());

describe('provedor de IA das edges: DeepSeek Flash', () => {
  it('trava endereço, chave, modelo e raciocínio desligado', () => {
    expect(AI_CHAT_COMPLETIONS_URL).toBe('https://api.deepseek.com/chat/completions');
    expect(AI_API_KEY_ENV).toBe('DEEPSEEK_API_KEY');
    expect(AI_CHAT_DEFAULTS).toEqual(DEFAULTS);
  });

  it.each([
    undefined,
    null,
    '',
    'deepseek-reasoner',
    'deepseek-v4-pro',
    'deepseek/deepseek-reasoner',
    'claude-opus-4-6',
    'openai/gpt-5',
    'google/gemini-2.5-pro',
    'huggingface/Qwen/Qwen3-30B-A3B',
  ])('modelo salvo no agente (%s) vira deepseek-flash', (salvo) => {
    expect(aiModel(salvo)).toBe('deepseek-flash');
  });

  it('o gateway envia Flash sem raciocínio mesmo se receber um modelo Pro', async () => {
    const fetchFalso = vi.fn((..._args: [string, RequestInit]) =>
      Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }))),
    );
    vi.stubGlobal('fetch', fetchFalso);
    // Caminho em variável: o módulo é Deno e não entra no typecheck do front.
    const modulo = join(FUNCTIONS, 'llm-gateway/providers/openai.ts');
    const { callOpenAICompatible } = await import(/* @vite-ignore */ modulo);
    await callOpenAICompatible(
      { model: 'deepseek-reasoner', messages: [], temperature: 0, max_tokens: 10 },
      'chave-de-teste',
      'deepseek',
    );
    const [url, init] = fetchFalso.mock.calls[0];
    expect(url).toBe('https://api.deepseek.com/chat/completions');
    expect(JSON.parse(String(init.body))).toMatchObject(DEFAULTS);
  });

  it('o streaming do gateway aplica os mesmos campos', () => {
    const gateway = readFileSync(join(FUNCTIONS, 'llm-gateway/index.ts'), 'utf8');
    expect(gateway).toMatch(
      /if \(opt\.provider === 'deepseek'\)\s*Object\.assign\(streamBody, AI_CHAT_DEFAULTS,/,
    );
  });

  it('o gateway não usa a chave da plataforma na OpenRouter', () => {
    // Por literal (qualquer aspa) ou pela constante do repo, com `Deno.env.get` ou `requireEnv`.
    const leAChave =
      /(?:Deno\.env\.get|requireEnv|probe)\([^;]*?(?:['"`]OPENROUTER_API_KEY['"`]|\bOPENROUTER_API_KEY_ENV\b)/;
    const usam = fontes()
      .filter((f) => leAChave.test(readFileSync(f, 'utf8')))
      .map(rel)
      .sort();
    expect(usam).toEqual([
      'health-check/index.ts', // só confere se a chave responde
      'notebook-podcast-generate/index.ts', // voz: o DeepSeek não tem
      'rag-embed-v2/index.ts', // embedding: o DeepSeek não tem
      'voice-transcribe/index.ts', // transcrição: o DeepSeek não tem
    ]);
  });

  it('toda chamada ao DeepSeek usa AI_CHAT_DEFAULTS', () => {
    let chamadas = 0;
    for (const arquivo of fontes()) {
      const texto = readFileSync(arquivo, 'utf8');
      const urls = texto.match(
        /fetch(?:WithTimeout)?\(\s*(?:AI_CHAT_COMPLETIONS_URL|LOVABLE_AI_URL)\b/g,
      );
      if (!urls) continue;
      chamadas += urls.length;
      const espalhados = texto.match(/\.\.\.AI_CHAT_DEFAULTS/g) ?? [];
      expect(espalhados.length, `${rel(arquivo)} chama sem AI_CHAT_DEFAULTS`).toBe(urls.length);
    }
    expect(chamadas).toBeGreaterThan(10);
  });

  it('a OpenRouter só aparece onde o DeepSeek não atende ou a chave é do workspace', () => {
    const usam = fontes()
      .filter((f) => /https:\/\/openrouter\.ai|OPENROUTER_BASE_URL/.test(readFileSync(f, 'utf8')))
      .map(rel)
      .sort();
    expect(usam).toEqual([
      '_shared/ai-provider.ts',
      'eval-judge/index.ts', // chave do workspace
      'health-check/index.ts', // só confere se a chave responde; não gera conteúdo
      'llm-gateway/index.ts', // chave do workspace
      'llm-gateway/providers/openrouter.ts', // chave do workspace
      'notebook-podcast-generate/index.ts', // voz
      'rag-embed-v2/index.ts', // embeddings
      'voice-transcribe/index.ts', // áudio
    ]);
  });

  it('o consumo registra o provedor e o custo do modelo que rodou', async () => {
    const linhas: Array<Record<string, unknown>> = [];
    const banco = {
      from: () => ({
        insert: (linha: Record<string, unknown>) => {
          linhas.push(linha);
          return Promise.resolve({ error: null });
        },
      }),
    };
    const uso = { prompt_tokens: 1_000_000, completion_tokens: 1_000_000 };
    const ctx = { caller: 'teste', workspaceId: 'ws' };
    await registrarConsumoLlm(banco, ctx, aiModel('claude-opus-4-6'), uso);
    await registrarConsumoLlm(banco, ctx, 'google/gemini-3-flash-preview', uso);
    expect(linhas[0]).toMatchObject({
      metadata: { model: 'deepseek-flash', provider: 'deepseek' },
    });
    expect(linhas[0].cost_usd).toBeCloseTo(0.75);
    expect(linhas[1]).toMatchObject({ metadata: { provider: 'openrouter' } });
    expect(aiCostUsd('deepseek-flash', 1_000_000, 0)).toBeCloseTo(0.15);
  });
});
