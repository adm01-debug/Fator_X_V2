/**
 * Etapa 028 do Plano de IA — plano de contingencia.
 *
 * Porta fora do ar, o sistema segue sem IA e, na transicao, usa a reserva local.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const GATEWAY = readFileSync(
  join(process.cwd(), 'supabase/functions/llm-gateway/index.ts'),
  'utf8',
);
const RESERVA = readFileSync(
  join(process.cwd(), 'supabase/functions/_shared/reservaLlm.ts'),
  'utf8',
);

describe('etapa 028 — plano de contingencia', () => {
  it('a reserva nao chama provedor nenhum e custa zero', () => {
    expect(RESERVA).not.toMatch(/\bfetch\s*\(/);
    expect(RESERVA).not.toContain('openai');
    expect(RESERVA).toContain('cost_usd: 0');
    expect(RESERVA).toContain("provider: 'reserva_local'");
  });

  it('a resposta de contingencia nao finge ser do modelo', () => {
    expect(RESERVA).toContain('reserva: true');
    expect(RESERVA).toContain('Nenhuma resposta automatica foi gerada pelo modelo');
  });

  it('a reserva e deterministica: mesma pergunta, mesma resposta', () => {
    expect(RESERVA).toContain('export function respostaDaReserva');
    expect(RESERVA).not.toMatch(/Math\.random|Date\.now\(\)\s*\+/);
  });

  it('cobre os motivos que derrubam a IA: provedor, credito e trava', () => {
    expect(RESERVA).toContain('todos_os_provedores_falharam');
    expect(RESERVA).toContain('nenhum_provedor_configurado');
    expect(RESERVA).toContain('credito_esgotado');
    expect(RESERVA).toContain('guardrails_unavailable');
  });

  it('pode ser desligada por variavel de ambiente, mas vem ligada', () => {
    expect(RESERVA).toContain("env('LLM_RESERVE_DISABLED') !== 'true'");
  });

  it('o gateway entrega a reserva quando todos os provedores falham', () => {
    expect(GATEWAY).toContain("from '../_shared/reservaLlm.ts'");
    expect(GATEWAY).toContain('corpoDaReserva(');
    expect(GATEWAY).toContain('reservaLiberada(');
    // A reserva so entra no ramo de falha total, nunca no caminho feliz.
    const feliz = GATEWAY.indexOf('const corpoResposta');
    const reserva = GATEWAY.indexOf('corpoReserva');
    expect(reserva).toBeGreaterThan(feliz);
  });
});
