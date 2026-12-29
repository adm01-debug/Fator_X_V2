import { describe, expect, it, vi, beforeEach } from 'vitest';

const perguntarAoModelo = vi.hoisted(() => vi.fn());

vi.mock('@/lib/aiStudio/llm', () => ({ perguntarAoModelo }));

import { documentarFluxo, documentacaoDoGrafo } from '@/lib/agentBlueprint';

const grafo = {
  nome: 'Atendimento',
  nos: [
    { id: 'a', type: 'trigger', label: 'Recebe mensagem' },
    { id: 'b', type: 'agent', label: 'Triagem' },
    { id: 'c', type: 'tool', label: 'Consulta pedido' },
    { id: 'd', type: 'agent', label: 'Humano' },
  ],
  ligacoes: [
    { source: 'a', target: 'b' },
    { source: 'b', target: 'c' },
    { source: 'b', target: 'd' },
  ],
};

beforeEach(() => perguntarAoModelo.mockReset());

describe('documentarFluxo', () => {
  it('usa a documentação escrita pelo modelo quando ele responde', async () => {
    perguntarAoModelo.mockResolvedValue({ content: '```json\n{"documentacao":"# Atendimento\\nTriagem decide."}\n```' });
    const r = await documentarFluxo(grafo);
    expect(r.pelaIa).toBe(true);
    expect(r.documentacao).toContain('Triagem decide.');
  });

  it('manda o grafo real no prompt, não um texto genérico', async () => {
    perguntarAoModelo.mockResolvedValue({ content: '{"documentacao":"ok"}' });
    await documentarFluxo(grafo);
    const prompt = perguntarAoModelo.mock.calls[0][0].prompt as string;
    expect(prompt).toContain('Consulta pedido');
    expect(prompt).toContain('b -> c');
  });

  it('cai para o grafo quando o modelo falha e diz o motivo', async () => {
    perguntarAoModelo.mockRejectedValueOnce(new Error('429 limite'));
    const r = await documentarFluxo(grafo);
    expect(r.pelaIa).toBe(false);
    expect(r.motivoQueda).toBe('429 limite');
    expect(r.documentacao).toContain('**Entradas:** Recebe mensagem.');
  });

  it('cai para o grafo quando o modelo devolve documentação vazia', async () => {
    perguntarAoModelo.mockResolvedValue({ content: '{"documentacao":"   "}' });
    const r = await documentarFluxo(grafo);
    expect(r.pelaIa).toBe(false);
    expect(r.motivoQueda).toBe('O modelo devolveu uma documentação vazia.');
  });
});

describe('documentacaoDoGrafo (rede de seguranca publica)', () => {
  it('nomeia a entrada e mostra as duas saidas quando ha bifurcacao', () => {
    const doc = documentacaoDoGrafo(grafo);
    expect(doc).toContain('**Entradas:** Recebe mensagem.');
    expect(doc).toContain('para Consulta pedido ou Humano');
    expect(doc).toContain('→ fim');
  });

  it('admite grafo vazio em vez de inventar conteudo', () => {
    const doc = documentacaoDoGrafo({ nome: 'Vazio', nos: [], ligacoes: [] });
    expect(doc).toContain('nenhum nó para documentar');
    expect(doc).not.toContain('## Sequência');
  });
});