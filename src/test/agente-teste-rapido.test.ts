import { describe, it, expect } from 'vitest';
import {
  montarPedidoTeste,
  motivoIndisponivel,
  lerRespostaTeste,
  lerErroTeste,
} from '@/lib/agente/testeRapido';

describe('teste real do agente no wizard', () => {
  it('só roda com prompt mínimo e mensagem preenchida', () => {
    expect(motivoIndisponivel('curto', 'oi')).toMatch(/10 caracteres/);
    expect(motivoIndisponivel('prompt suficientemente longo', '   ')).toMatch(/mensagem/);
    expect(motivoIndisponivel('prompt suficientemente longo', 'oi')).toBeNull();
  });

  it('monta o corpo no formato da function quick-agent-test', () => {
    const p = montarPedidoTeste('Você é um consultor.', 'Olá', 'google/gemini-2.5-flash');
    expect(p).toEqual({
      system_prompt: 'Você é um consultor.',
      user_message: 'Olá',
      model: 'google/gemini-2.5-flash',
    });
  });

  it('sem modelo escolhido usa o padrão do wizard', () => {
    expect(montarPedidoTeste('prompt ok', 'oi', '').model).toBe('google/gemini-2.5-flash');
  });

  it('lê a resposta da edge e não inventa número ausente', () => {
    const r = lerRespostaTeste({
      response: 'Olá! Como posso ajudar?',
      model_used: 'google/gemini-2.5-flash',
      latency_ms: 480,
      total_tokens: 120,
    });
    expect(r.texto).toBe('Olá! Como posso ajudar?');
    expect(r.modeloUsado).toBe('google/gemini-2.5-flash');
    expect(r.latenciaMs).toBe(480);
    expect(r.tokens).toBe(120);
    expect(r.custoUsd).toBeNull();
  });

  it('resposta vazia/nula vira texto vazio sem quebrar', () => {
    expect(lerRespostaTeste(null).texto).toBe('');
    expect(lerRespostaTeste({ response: 42 }).texto).toBe('');
  });

  it('lê o motivo do erro devolvido pela edge', () => {
    expect(lerErroTeste({ error: 'Modelo não suportado: foo' })).toBe(
      'Modelo não suportado: foo',
    );
    expect(lerErroTeste(null)).toBe('Falha ao testar o agente.');
  });
});
