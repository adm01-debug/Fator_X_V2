import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FERRAMENTAS_DO_MOTOR, ferramentasDoAgente } from '@/data/ferramentasDoMotor';

const PASTA = 'supabase/functions/smolagent-runtime';
const noMotor = new Set(
  ['index.ts', 'ferramentas.ts'].flatMap((arquivo) =>
    [...readFileSync(join(PASTA, arquivo), 'utf8').matchAll(/^\s+name: '([a-z_]+)',$/gm)].map(
      (m) => m[1],
    ),
  ),
);

describe('ferramentas dos modelos x motor', () => {
  it('toda ferramenta anunciada como executável existe no smolagent-runtime', () => {
    expect(noMotor.size).toBeGreaterThan(10);
    expect(Object.keys(FERRAMENTAS_DO_MOTOR).filter((n) => !noMotor.has(n))).toEqual([]);
  });

  it('traduz o nome do modelo para o do motor e não repete a mesma ferramenta', () => {
    const lista = ferramentasDoAgente(['search_crm', 'search_products', 'consult_oracle']);
    expect(lista.map((f) => [f.name, f.enabled])).toEqual([
      ['search_entities', true],
      ['oracle_council', true],
    ]);
  });

  it('o que o motor não executa entra desligado e dito como tal', () => {
    const [f] = ferramentasDoAgente(['send_email']);
    expect(f).toMatchObject({ name: 'send_email', enabled: false });
    expect(f.description).toMatch(/ainda não executa/);
  });

  it('a base de conhecimento já é consultada em toda conversa: não vira ferramenta', () => {
    expect(ferramentasDoAgente(['search_knowledge', 'knowledge_base'])).toEqual([]);
  });
});
