/**
 * O `notification-sender` grava in_app só com `recipient_address`; a caixa de entrada
 * filtrava apenas `recipient_id` e o destinatário nunca via a notificação.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('notif-endereco').client };
});

import { getInAppNotifications, markAllRead } from '@/services/notificationEngineService';

const db = getSharedSupabaseMock('notif-endereco');

describe('notificações in_app por endereço', () => {
  beforeEach(() => {
    db.reset();
    db.setResult({ data: [{ id: 'n1', created_at: '2026-12-01' }], error: null });
  });

  it('lê também as linhas sem recipient_id, pelo uuid ou e-mail, sem duplicar', async () => {
    const linhas = await getInAppNotifications('user-1', false, 'ana_b@x.com');

    expect(linhas).toHaveLength(1);
    expect(db.calls.is).toHaveBeenCalledWith('recipient_id', null);
    // `ilike` acha `Ana_B@x.com`; o `_` do endereço vai escapado para não ser curinga.
    expect(db.calls.or).toHaveBeenCalledWith(
      String.raw`recipient_address.eq."user-1",recipient_address.ilike."ana\\_b@x.com"`,
    );
  });

  it('marcar todas como lidas cobre as mesmas linhas', async () => {
    expect(await markAllRead('user-1')).toBe(1);
    expect(db.calls.or).toHaveBeenCalledWith('recipient_address.eq."user-1"');
    expect(db.calls.eq).toHaveBeenCalledWith('recipient_id', 'user-1');
  });
});
