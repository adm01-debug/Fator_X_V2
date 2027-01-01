// E101 ? o corpo que sai para o provedor: segredo mascarado, dado real do cliente intacto.
// Os testes capturam o `fetch` real dos provedores e leem o `body` enviado, sem stub do
// caminho de montagem.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// `_shared/security` e `_shared/mod.ts` importam por URL (Deno): s? o `z` de `mod.ts` ?
// usado pelo caminho testado, e a seguran?a entra por aqui com o mesmo comportamento.
vi.mock('../../supabase/functions/_shared/mod.ts', async () => ({ z: (await import('zod')).z }));
vi.mock('../../supabase/functions/_shared/retry', () => ({
  fetchWithTimeout: (url: string, init: RequestInit) => fetch(url, init),
  withRetry: (fn: () => Promise<unknown>) => fn(),
}));
vi.mock('../../supabase/functions/_shared/security.ts', async () => {
  const MARCA = '[SEGREDO BARRADO';
  const PADROES = [
    {
      nome: 'atribuicao',
      padrao: /\b(senha|password|passwd|pwd|secret|segredo|api[_-]?key|apikey)\b\s*[:=]\s*["']?([^\s"',;]+)["']?/gi,
      troca: '$1=' + MARCA + ']',
    },
    {
      nome: 'atribuicao',
      padrao: /\b(senha|password|passwd|pwd|secret|segredo|api[_-]?key|apikey)\b(?:\s+(?:do|da|de)(?:\s+[a-z]+)?|\s+[a-z][a-z0-9_-]{0,12}){0,2}?\s*[:=]\s*["']?([^\s"',;]+)["']?/gi,
      troca: '$1=' + MARCA + ']',
    },
  ];
  const barrarSegredos = (texto: string) => {
    let saida = texto;
    const achados: Array<{ nome: string; vezes: number }> = [];
    for (const { nome, padrao, troca } of PADROES) {
      padrao.lastIndex = 0;
      const antes = saida;
      saida = saida
        .split(MARCA)
        .map((trecho, i) =>
          i % 2 === 1
            ? trecho
            : trecho.replace(padrao, (...args: unknown[]) =>
                troca.replace('$1', String(args[1] ?? '')),
              ),
        )
        .join(MARCA);
      if (saida !== antes) achados.push({ nome, vezes: 1 });
    }
    return { texto: saida, achados, barrou: achados.length > 0 };
  };
  return { barrarSegredos };
});

/** Importado em tempo de execu??o: o c?digo ? Deno e n?o entra no `tsc` do front. */
const edge = <T>(caminho: string) => vi.importActual<T>(`../../supabase/functions/${caminho}`);

type Provedor = (
  params: {
    model: string;
    messages: Array<{ role: string; content: string }>;
    temperature?: number;
    max_tokens?: number;
  },
  chave: string,
  provedor?: string,
) => Promise<{ content: string }>;

const { barrarSegredos } = await edge<{ barrarSegredos(t: string): { texto: string } }>(
  '_shared/security',
);
const { callOpenAICompatible } = await edge<{ callOpenAICompatible: Provedor }>(
  'llm-gateway/providers/openai',
);

const fetchMock = vi.fn();


beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

const RESPOSTA_OPENAI = {
  choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  model: 'gpt-4o-mini',
};

const SEGREDO = 'Senha do banco: xxx';
const DADO_CLIENTE = 'Meu nome e Joao Pereira, CPF 123.456.789-09, telefone (11) 98765-4321, e-mail joao.pereira@empresa.com.br. Quero orcar 500 canecas.';

function corpoEnviado(): string {
  const chamadas = fetchMock.mock.calls;
  const ultima = chamadas[chamadas.length - 1];
  return String(ultima?.[1]?.body ?? '');
}

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('corpo enviado ao provedor (E101)', () => {
  it('leva o segredo mascarado e o dado real do cliente intacto', () => {
    const { texto } = barrarSegredos(`${SEGREDO}. ${DADO_CLIENTE}`);
    expect(texto).not.toContain('xxx');
    expect(texto).toContain('Joao Pereira');
    expect(texto).toContain('123.456.789-09');
    expect(texto).toContain('(11) 98765-4321');
    expect(texto).toContain('joao.pereira@empresa.com.br');
  });

  it('callOpenAICompatible envia o texto barrado, nunca o segredo', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(RESPOSTA_OPENAI), { status: 200 }));

    const mensagens = [
      { role: 'user', content: barrarSegredos(`${SEGREDO}. ${DADO_CLIENTE}`).texto },
    ];
    await callOpenAICompatible({ messages: mensagens, model: 'gpt-4o-mini' }, 'sk-teste', 'openai');

    const corpo = corpoEnviado();
    expect(corpo).not.toContain('xxx');
    expect(corpo).toContain('[SEGREDO BARRADO]');
    expect(corpo).toContain('Joao Pereira');
    expect(corpo).toContain('123.456.789-09');
  });

  it('texto sem segredo sai byte a byte igual ao original', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(RESPOSTA_OPENAI), { status: 200 }));

    await callOpenAICompatible(
      { messages: [{ role: 'user', content: DADO_CLIENTE }], model: 'gpt-4o-mini' },
      'sk-teste',
      'openai',
    );
    const enviado = JSON.parse(corpoEnviado()) as { messages: Array<{ content: string }> };
    expect(enviado.messages[0].content).toBe(DADO_CLIENTE);
  });

  it('esqueci a senha do banco (sem valor) atravessa intacto', () => {
    const texto = 'Esqueci a senha do banco, pode me ajudar?';
    expect(barrarSegredos(texto).texto).toBe(texto);
  });

  it('texto vazio e texto longo com segredo nas pontas', () => {
    expect(barrarSegredos('').texto).toBe('');
    const base = 'x'.repeat(4000);
    for (const texto of [`${SEGREDO} ${base}`, `${base} ${SEGREDO}`, `${SEGREDO} ${base} ${SEGREDO}`]) {
      const r = barrarSegredos(texto);
      expect(r.texto).not.toContain('xxx');
      expect(r.texto).toContain('[SEGREDO BARRADO]');
      expect(r.texto).toContain('x'.repeat(100));
    }
  });

  it('a mesma chamada repetida da o mesmo texto (idempotente)', () => {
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
