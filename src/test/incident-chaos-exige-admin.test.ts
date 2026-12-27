/**
 * `disable_chaos` roda com service_role: sem trava, qualquer membro desligava os
 * experimentos alheios, que a RLS só deixa o dono ou o admin alterar.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  runIncidentActions,
  type IncidentDb,
} from '../../supabase/functions/incident-orchestrator/actions.ts';

function banco() {
  const query = {
    eq: () => query,
    select: () => Promise.resolve({ data: [{ id: 'c1' }], error: null }),
  };
  const update = vi.fn(() => query);
  return { db: { from: () => ({ update }) } as unknown as IncidentDb, update };
}

describe('disable_chaos', () => {
  it('sem admin do workspace não altera experimento nenhum', async () => {
    const { db, update } = banco();
    const { status, results } = await runIncidentActions(
      db,
      'ws',
      [{ type: 'disable_chaos' }],
      false,
    );
    expect(update).not.toHaveBeenCalled();
    expect(results[0]).toMatchObject({ ok: false, disabled_count: 0 });
    expect(status).toBe('failed');
  });

  it('admin desliga os experimentos ativos', async () => {
    const { db, update } = banco();
    const { results } = await runIncidentActions(db, 'ws', [{ type: 'disable_chaos' }], true);
    expect(update).toHaveBeenCalledWith({ enabled: false });
    expect(results[0]).toMatchObject({ ok: true, disabled_count: 1 });
  });
});
