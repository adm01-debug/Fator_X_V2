import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NODE_TYPES } from '@/components/workflows/nodes';

/**
 * Paridade UI ↔ motor.
 *
 * A UI oferecia 19 tipos de nó e o motor `workflow-engine-v2` tratava 6, com
 * nomes diferentes (`condition` vs `conditional`, `human_approval` vs
 * `hitl_gate`, `output` vs `end`, `tool` vs `tool_call`). Todo nó fora do
 * switch caía no caminho mudo e o passo era dado como concluído sem executar
 * nada. Este teste é a trava: um nó novo no editor sem tratamento no motor
 * quebra aqui, não em produção.
 */

const ENGINE = resolve(__dirname, '../../supabase/functions/workflow-engine-v2/index.ts');

function lerMotor(): string {
  return readFileSync(ENGINE, 'utf-8');
}

/** Tipos da UI que o motor atende por alias em vez de `node.type ===`. */
const ALIASES: Record<string, string> = {
  start: 'trigger',
  condition: 'conditional',
  human_approval: 'hitl_gate',
  output: 'end',
  cron_trigger: 'trigger',
  webhook_trigger: 'trigger',
};

describe('workflow-engine-v2 — paridade com os nós do editor', () => {
  const fonte = lerMotor();

  const tratados = new Set(
    [...fonte.matchAll(/node\.type === '([a-z_]+)'/g)].map((m) => m[1]),
  );
  const aliasDoMotor = new Set(
    [...(fonte.match(/const NODE_ALIAS[\s\S]*?\n {4}\};/)?.[0] ?? '').matchAll(/: '([a-z_]+)'/g)].map(
      (m) => m[1],
    ),
  );

  it('todo nó oferecido no editor tem tratamento no motor', () => {
    const semTratamento = Object.keys(NODE_TYPES).filter((tipo) => {
      const alvo = ALIASES[tipo] ?? tipo;
      return !tratados.has(alvo);
    });
    expect(semTratamento, `nós sem handler no motor: ${semTratamento.join(', ')}`).toEqual([]);
  });

  it('o motor declara os aliases usados pelos nós do editor', () => {
    const faltando = Object.entries(ALIASES)
      .filter(([tipo]) => tipo in NODE_TYPES)
      .filter(([, alvo]) => !aliasDoMotor.has(alvo));
    expect(faltando.map(([tipo]) => tipo)).toEqual([]);
  });

  it('normaliza o formato do React Flow (`data.label` / `data.config`)', () => {
    expect(fonte).toContain('data.config ?? data.settings');
  });

  it('resolve o nó de entrada em vez de assumir `step_0`', () => {
    expect(fonte).toMatch(/entry_node/);
    // `step_0` so pode ser usado no grafo de fallback (`workflow_steps`).
    const entradaPadrao = fonte.match(/entry_node:.*step_0/);
    expect(entradaPadrao?.[0] ?? '').not.toMatch(/wfConfig\.entry_node/);
  });

  it('`crm_action` grava no CRM nativo e emite evento', () => {
    expect(fonte).toContain('crm_deals');
    expect(fonte).toContain('crm_events');
  });
});
