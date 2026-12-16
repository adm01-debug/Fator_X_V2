/**
 * Fronteira das faixas de status de SLO.
 *
 * A disponibilidade era classificada em tres lugares com dois limiares
 * diferentes: painel interativo e PDF usavam 0.99 do alvo, e o helper
 * `sloHealth` usava 0.95. O mesmo numero aparecia como "Atencao" numa tela
 * e "Critico" no PDF do mesmo agente.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_SLO_TARGETS } from '@/hooks/useAgentSLOTargets';
import { sloHealth } from '@/components/agents/detail/agentMetricsHelpers';

const alvo = { label: 'disponibilidade', target: DEFAULT_SLO_TARGETS.availability, unit: '%' };

describe('sloHealth: fronteira de disponibilidade', () => {
  it('acima ou igual ao alvo e saudavel', () => {
    expect(sloHealth({ ...alvo, value: alvo.target })).toBe('healthy');
    expect(sloHealth({ ...alvo, value: alvo.target + 0.5 })).toBe('healthy');
  });

  it('0.99 do alvo ainda e atencao, nao critico', () => {
    expect(sloHealth({ ...alvo, value: alvo.target * 0.99 })).toBe('warning');
    expect(sloHealth({ ...alvo, value: alvo.target - 0.5 })).toBe('warning');
  });

  it('abaixo de 0.99 do alvo e critico', () => {
    expect(sloHealth({ ...alvo, value: alvo.target * 0.99 - 0.01 })).toBe('critical');
    expect(sloHealth({ ...alvo, value: 90 })).toBe('critical');
  });

  it('o antigo limiar de 0.95 nao se aplica mais', () => {
    // 95% do alvo (94.05) era 'warning' quando a fronteira era 0.95.
    expect(sloHealth({ ...alvo, value: 94.5 })).toBe('critical');
  });
});

describe('sloHealth: fronteira de latencia (menor e melhor)', () => {
  const lat = { label: 'p95', target: 2000, unit: 'ms', inverted: true };

  it('dentro do alvo e saudavel', () => {
    expect(sloHealth({ ...lat, value: 1500 })).toBe('healthy');
    expect(sloHealth({ ...lat, value: 2000 })).toBe('healthy');
  });

  it('ate 1.5x do alvo e atencao', () => {
    expect(sloHealth({ ...lat, value: 2001 })).toBe('warning');
    expect(sloHealth({ ...lat, value: 3000 })).toBe('warning');
  });

  it('acima de 1.5x do alvo e critico', () => {
    expect(sloHealth({ ...lat, value: 3001 })).toBe('critical');
  });
});
