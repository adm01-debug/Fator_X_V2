import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Achados D1-A04 / ACB-04 / ?2.A-17 do `docs/garimpo/PLANEJADO.csv`: a
 * "criação mágica" do wizard procurava palavras (`includes('suporte')`),
 * esperava 2 s de `setTimeout` e devolvia um prompt montado por concatenação,
 * como se tivesse vindo da IA. Agora pede ao `llm-gateway` e o resultado passa
 * por `normalizarBlueprint`, que descarta o que o wizard não sabe usar.
 */
const perguntar = vi.fn();

vi.mock('@/lib/aiStudio/llm', () => ({
  MODELO_PADRAO: 'deepseek-flash',
  perguntarAoModelo: (...a: unknown[]) => perguntar(...a),
}));

const { gerarBlueprint, normalizarBlueprint, extrairJson, rascunhoLocal } = await import(
  '@/lib/agentBlueprint'
);

beforeEach(() => {
  perguntar.mockReset();
});

describe('normalizarBlueprint', () => {
  it('mantém o que é válido e descarta tipo, modelo e ferramenta fora da lista', () => {
    const r = normalizarBlueprint({
      name: '  Oráculo de Compras ',
      emoji: '🛒',
      mission: 'Achar o fornecedor mais barato',
      type: 'compras',
      model: 'modelo-inexistente',
      tools: ['search', 'root_shell', { name: 'code' }],
      guardrails: ['pii', 'inventado'],
      system_prompt: '## Persona\nComprador.',
    });
    expect(r.name).toBe('Oráculo de Compras');
    expect(r.type).toBe('chatbot');
    expect(r.model).toBeUndefined();
    expect(r.tools).toEqual([
      { name: 'search', enabled: true },
      { name: 'code', enabled: true },
    ]);
    expect(r.guardrails).toEqual([{ name: 'pii' }]);
  });

  it('recusa resposta sem nome', () => {
    expect(() => normalizarBlueprint({ mission: 'x' })).toThrow(/nome do agente/);
  });

  it('recusa resposta que não é objeto', () => {
    expect(() => normalizarBlueprint('texto solto')).toThrow(/rascunho utilizável/);
  });
});

describe('extrairJson', () => {
  it('tolera cerca de código e texto antes do objeto', () => {
    expect(extrairJson('Claro!\n```json\n{"name":"A"}\n```')).toEqual({ name: 'A' });
  });

  it('falha quando não há objeto', () => {
    expect(() => extrairJson('sem json')).toThrow(/rascunho utilizável/);
  });
});

describe('gerarBlueprint', () => {
  it('usa o rascunho do modelo quando ele responde no formato', async () => {
    perguntar.mockResolvedValue({
      content: JSON.stringify({
        name: 'Agente de Licitações',
        type: 'analyst',
        model: 'gpt-4o',
        tools: ['search'],
        guardrails: ['pii'],
        system_prompt: '## Persona\nAnalista.',
      }),
    });
    const r = await gerarBlueprint('monitorar licitações públicas');
    expect(r.pelaIa).toBe(true);
    expect(r.rascunho.name).toBe('Agente de Licitações');
    expect(r.rascunho.type).toBe('analyst');
    expect(perguntar).toHaveBeenCalledTimes(1);
  });

  it('cai para o rascunho local, sem esconder o motivo, quando o modelo falha', async () => {
    perguntar.mockRejectedValue(new Error('orçamento do workspace esgotado'));
    const r = await gerarBlueprint('agente de suporte ao cliente');
    expect(r.pelaIa).toBe(false);
    expect(r.motivoQueda).toMatch(/orçamento/);
    expect(r.rascunho.mission).toContain('suporte');
  });

  it('não chama o modelo com ideia vazia', async () => {
    await expect(gerarBlueprint('   ')).rejects.toThrow(/Descreva o agente/);
    expect(perguntar).not.toHaveBeenCalled();
  });
});

describe('rascunhoLocal', () => {
  it('devolve prompt com as quatro seções e guardrails básicos', () => {
    const r = rascunhoLocal('agente que responde dúvidas de frete');
    for (const secao of ['## Persona', '## Escopo', '## Formato', '## Regras']) {
      expect(r.system_prompt).toContain(secao);
    }
    expect(r.guardrails?.map((g) => g.name)).toEqual(['pii', 'toxicity']);
  });
});