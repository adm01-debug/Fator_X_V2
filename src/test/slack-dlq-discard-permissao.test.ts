/**
 * Descartar a DLQ do Slack respondia 403 para todo mundo: a RPC era chamada com
 * um argumento que não existe, pela service_role, e o erro era ignorado.
 */
import { describe, it, expect } from 'vitest';
import { ehAdminDoWorkspace } from '../../supabase/functions/slack-dlq-discard/permissao.ts';

/** Como no banco: só `(_user_id, _workspace_id)`, e só para o próprio usuário. */
const clienteDoUsuario = (uid: string, admins: string[]) => ({
  rpc: async (fn: string, args: Record<string, unknown>) => {
    if (fn !== 'is_workspace_admin' || !args._user_id || !args._workspace_id) {
      return { data: null, error: { message: 'function does not exist' } };
    }
    return { data: args._user_id === uid && admins.includes(uid), error: null };
  },
});

describe('ehAdminDoWorkspace', () => {
  it('libera o admin do workspace', async () => {
    await expect(ehAdminDoWorkspace(clienteDoUsuario('u1', ['u1']), 'u1', 'ws')).resolves.toBe(
      true,
    );
  });

  it('nega quem não é admin', async () => {
    await expect(ehAdminDoWorkspace(clienteDoUsuario('u2', ['u1']), 'u2', 'ws')).resolves.toBe(
      false,
    );
  });

  it('erro da RPC é lançado, não vira "sem permissão"', async () => {
    const quebrado = { rpc: async () => ({ data: null, error: { message: 'timeout' } }) };
    await expect(ehAdminDoWorkspace(quebrado, 'u1', 'ws')).rejects.toThrow('timeout');
  });
});
