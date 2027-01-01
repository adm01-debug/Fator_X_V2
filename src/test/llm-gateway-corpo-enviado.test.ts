/**
 * E101 ? o corpo que chega ao provedor de IA.
 *
 * Importa o c?digo real (`_shared/security` e o provedor) e troca s? a rede: o teste l? o
 * `body` do `fetch`, ent?o um segredo que volte a escapar reprova aqui. Os casos de
 * "esqueci a senha" e "texto limpo igual byte a byte" garantem que o dado de neg?cio
 * (nome, CPF, telefone, e-mail) chega intacto ao modelo ? requisito D21.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// `security.ts` importa o `timingSafeEqual` por URL (Deno): troca por equivalente local.
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => {
    let diff = a.length ^ b.length;
    for (let i = 0; i < Math.min(a.length, b.length); i++) diff |= a[i] ^ b[i];
    return diff === 0;
  },
}));
// `_shared/mod.ts` tamb?m importa por URL; o caminho testado s? usa o `z` dele.
vi.mock('../../supabase/functions/_shared/mod.ts', async () => ({ z: (await import('zod')).z }));

type Resposta = { content: string };
type Provedor = (
  params: {
    model: string;
    messages: Array<{ role: string; content: string }>;
    temperature?: number;
    max_tokens?: number;
  },
  chave: string,
  provedor?: string,
) => Promise<Resposta>;

const { barrarSegredos } = await vi.importActual<{
  barrarSegredos(t: string): { texto: string; achados: string[]; barrou: boolean };
}>('../../supabase/functions/_shared/security.ts');
const { callOpenAICompatible } = await vi.importActual<{ callOpenAICompatible: Provedor }>(
  '../../supabase/functions/llm-gateway/providers/openai.ts',
);

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockResolvedValue(
    new Response(
      JSON.stringify({
        choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
      { status: 200 },
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());

const SEGREDO = 'Senha do banco: xxx';
const DADO_CLIENTE =
  'Meu nome e Joao Pereira, CPF 123.456.789-09, telefone (11) 98765-4321, e-mail joao.pereira@empresa.com.br. Quero orcar 500 canecas.';

function corpoEnviado(): string {
  const chamadas = fetchMock.mock.calls;
  return String((chamadas[chamadas.length - 1]?.[1] as RequestInit)?.body ?? '');
}

describe('corpo enviado ao provedor (E101)', () => {
  it('o segredo e mascarado e o dado real do cliente segue intacto', () => {
    const { texto, barrou } = barrarSegredos(`${SEGREDO}. ${DADO_CLIENTE}`);
    expect(barrou).toBe(true);
    expect(texto).not.toContain('xxx');
    expect(texto).toContain('[SEGREDO BARRADO]');
    expect(texto).toContain('Joao Pereira');
    expect(texto).toContain('123.456.789-09');
    expect(texto).toContain('(11) 98765-4321');
    expect(texto).toContain('joao.pereira@empresa.com.br');
  });

  it('o provedor recebe o texto barrado, nunca o segredo', async () => {
    const mensagens = [
      { role: 'user' as const, content: barrarSegredos(`${SEGREDO}. ${DADO_CLIENTE}`).texto },
    ];
    await callOpenAICompatible({ messages: mensagens, model: 'gpt-4o-mini' }, 'sk-teste', 'openai');

    const corpo = corpoEnviado();
    expect(corpo).not.toContain('xxx');
    expect(corpo).toContain('[SEGREDO BARRADO]');
    expect(corpo).toContain('Joao Pereira');
    expect(corpo).toContain('123.456.789-09');
  });

  it('texto sem segredo sai igual ao original, sem redigir PII (D21)', async () => {
    await callOpenAICompatible(
      { messages: [{ role: 'user', content: DADO_CLIENTE }], model: 'gpt-4o-mini' },
      'sk-teste',
      'openai',
    );
    const enviado = JSON.parse(corpoEnviado()) as { messages: Array<{ content: string }> };
    expect(enviado.messages[0].content).toBe(DADO_CLIENTE);
  });

  it('sem valor depois do rotulo, o texto atravessa intacto', () => {
    const texto = 'Esqueci a senha do banco, pode me ajudar?';
    expect(barrarSegredos(texto).barrou).toBe(false);
    expect(barrarSegredos(texto).texto).toBe(texto);
  });

  it('texto vazio e segredo nas duas pontas de um texto longo', () => {
    expect(barrarSegredos('').texto).toBe('');
    const base = 'canecas '.repeat(500);
    for (const texto of [`${SEGREDO} ${base}`, `${base} ${SEGREDO}`, `${SEGREDO} ${base} ${SEGREDO}`]) {
      const r = barrarSegredos(texto);
      expect(r.texto).not.toContain('xxx');
      expect(r.texto).toContain('[SEGREDO BARRADO]');
      expect(r.texto).toContain('canecas');
    }
  });

  it('a mesma chamada repetida da o mesmo texto e nao remascara a marca', () => {
    const texto = `${SEGREDO}. ${DADO_CLIENTE}`;
    const um = barrarSegredos(texto).texto;
    expect(barrarSegredos(texto).texto).toBe(um);
    expect(barrarSegredos(um).texto).toBe(um);
  });

  it('chamadas concorrentes nao misturam resultado', async () => {
    const textos = Array.from({ length: 20 }, (_, i) => `${SEGREDO} item ${i}`);
    const saida = await Promise.all(textos.map((t) => Promise.resolve(barrarSegredos(t).texto)));
    saida.forEach((texto, i) => {
      expect(texto).not.toContain('xxx');
      expect(texto).toContain(`item ${i}`);
    });
  });
});
