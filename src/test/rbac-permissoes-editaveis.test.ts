/**
 * Etapa D1-B05 — o catálogo de funções era somente leitura.
 *
 * A tela de permissões só listava o que cada função tem. A escrita vive numa
 * função do banco (`set_role_permission`) porque `role_permissions` só aceita
 * escrita de `service_role`; estes casos prendem o contrato do serviço e o
 * painel de edição.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { rpc: mocks.rpc },
}));

import { setRolePermission } from '@/services/rbacService';

const ROOT = resolve(__dirname, '..');
const read = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf8');

beforeEach(() => vi.clearAllMocks());

describe('setRolePermission', () => {
  it('concede pela função do banco com os parâmetros nomeados', async () => {
    mocks.rpc.mockResolvedValue({ error: null });
    await setRolePermission('role-1', 'perm-9', true);
    expect(mocks.rpc).toHaveBeenCalledWith('set_role_permission', {
      p_role_id: 'role-1',
      p_permission_id: 'perm-9',
      p_granted: true,
    });
  });

  it('retira com p_granted falso', async () => {
    mocks.rpc.mockResolvedValue({ error: null });
    await setRolePermission('role-1', 'perm-9', false);
    expect(mocks.rpc).toHaveBeenCalledWith(
      'set_role_permission',
      expect.objectContaining({ p_granted: false }),
    );
  });

  it('propaga o erro do banco para a tela não mentir', async () => {
    const error = new Error('not allowed');
    mocks.rpc.mockResolvedValue({ error });
    await expect(setRolePermission('role-1', 'perm-9', true)).rejects.toThrow('not allowed');
  });
});

describe('a tela de permissões é editável', () => {
  const page = read('pages/RolePermissionsPage.tsx');

  it('usa a escrita e não desenha a linha como div inerte', () => {
    expect(page).toContain('setRolePermission');
    expect(page).toContain('onClick={() => void toggle(p)}');
    expect(page).toContain('aria-pressed={has}');
  });

  it('só administrador pode gravar', () => {
    // Papel global (sem workspace) só é alterado por administrador da plataforma;
    // dentro do workspace, pelo administrador do próprio workspace.
    expect(page).toContain('const canEdit = papelGlobal ? isPlatformAdmin === true : isAdmin;');
    expect(page).toContain('disabled={!canEdit || savingId === p.id}');
  });
});

describe('migração da função de escrita', () => {
  const sql = read('../supabase/migrations/20261215010000_rbac_escrita_de_permissoes.sql');

  it('exige administrador e audita', () => {
    expect(sql).toContain('is_workspace_admin');
    expect(sql).toContain('SECURITY DEFINER');
    expect(sql).toContain('SET search_path = public');
    expect(sql).toContain('audit_log_v2');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.set_role_permission');
  });
});
