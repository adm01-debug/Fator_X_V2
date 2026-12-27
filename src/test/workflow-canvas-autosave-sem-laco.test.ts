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
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useWorkflowAutosave } from '@/hooks/useWorkflowAutosave';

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

  describe('no hook de verdade', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    /** O que o canvas passa a cada render: nós e arestas sempre com referência nova. */
    const observar = (id: string) => JSON.stringify({ nodes: [{ id }], edges: [], name: 'X' });
    const montar = <T,>(inicial: T) => {
      const onSave = vi.fn();
      const { rerender } = renderHook(
        // `onSave` também muda de identidade a cada render, como no componente.
        ({ v }: { v: T }) => useWorkflowAutosave({ watchValue: v, onSave: () => onSave(), delay: 3000 }),
        { initialProps: { v: inicial } },
      );
      const passar = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
      return { onSave, passar, render: (v: T) => rerender({ v }) };
    };

    it('a série de valores é estável para o mesmo par de nós', async () => {
      const { onSave, passar, render } = montar(observar('n1'));
      await passar(10_000);
      expect(onSave, 'salvou só por abrir o canvas').not.toHaveBeenCalled();

      render(observar('n2'));
      await passar(3_000);
      expect(onSave).toHaveBeenCalledTimes(1);

      // O save recarrega a lista e força render novo com o mesmo conteúdo: não pode rearmar.
      for (let i = 0; i < 5; i += 1) {
        render(observar('n2'));
        await passar(3_000);
      }
      expect(onSave).toHaveBeenCalledTimes(1);
    });

    it('com um literal de objeto, a forma antiga, o laço volta (é o que o caso acima pega)', async () => {
      const { onSave, passar, render } = montar<unknown>({ id: 'n1' });
      for (let i = 0; i < 3; i += 1) {
        render({ id: 'n1' });
        await passar(3_000);
      }
      expect(onSave).toHaveBeenCalledTimes(3);
    });

    it('edição em sequência grava uma vez, depois da pausa', async () => {
      const { onSave, passar, render } = montar(observar('n1'));
      for (const id of ['a', 'b', 'c']) {
        render(observar(id));
        await passar(1_000);
      }
      expect(onSave).not.toHaveBeenCalled();
      await passar(3_000);
      expect(onSave).toHaveBeenCalledTimes(1);
    });
  });
});
