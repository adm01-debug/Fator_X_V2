/**
 * Etapa 242 do `docs/qa/04-PLANO.md` (HK-LOOP-01).
 *
 * O `watchValue` do autosave era um literal de objeto — identidade nova a cada
 * render — e o efeito do hook depende dele. Como o próprio save dispara
 * `fetchWorkflows()` (que derruba um render novo), o timer de 3 s rearmava sem
 * parar: gravação contínua em `workflows` + `workflow_steps` com o canvas aberto.
 *
 * O que se tranca aqui: com nodes/edges/name idênticos, o valor observado não
 * muda — o laço não pode voltar pelo caminho da identidade.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const FONTE = readFileSync(
  join(process.cwd(), 'src/components/workflows/WorkflowCanvasTab.tsx'),
  'utf-8',
);

describe('canvas de workflow — o autosave não pode rearmar sozinho', () => {
  it('o watchValue é serializado por valor, não um literal de objeto', () => {
    expect(FONTE).toMatch(/const watchValue\s*=\s*useMemo\(/);
    expect(FONTE).toMatch(
      /JSON\.stringify\(\{\s*nodes: canvasNodes, edges: canvasEdges, name: canvasName\s*\}\)/,
    );
    // A forma antiga: objeto literal inline passado direto ao hook.
    expect(FONTE).not.toMatch(/useWorkflowAutosave\(\{\s*watchValue: \{/s);
  });

  it('o autosave não dispara toast de save manual', () => {
    expect(FONTE).toMatch(/silencioso:\s*true/);
  });

  it('a série de valores é estável para o mesmo par de nós', () => {
    const nodes = [{ id: 'n1' }];
    const edges: unknown[] = [];
    const a = JSON.stringify({ nodes, edges, name: 'X' });
    // Mesma forma com referências novas — o que acontece a cada arraste no ReactFlow.
    const b = JSON.stringify({ nodes: [{ id: 'n1' }], edges: [], name: 'X' });
    expect(a).toBe(b);
    expect(JSON.stringify({ nodes: [{ id: 'n2' }], edges, name: 'X' })).not.toBe(a);
  });
});
