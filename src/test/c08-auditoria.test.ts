import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

vi.mock('@/integrations/supabase/externalClient', async () => {
  const { getSharedSupabaseMock: get } = await import('@/test/utils/supabaseMock');
  return { supabaseExternal: get('c08').client };
});

import { getUserPermissions, getUserRole } from '@/services/rbacService';
import { listAgentsForDashboard } from '@/services/dashboardService';
import { listAuditEntries } from '@/services/auditLogService';
import { podeVerRota } from '@/lib/navegacao/permissoesMenu';
import { getSharedSupabaseMock } from '@/test/utils/supabaseMock';

const db = getSharedSupabaseMock('c08');

beforeEach(() => db.reset());

describe('papel sem linha em user_roles (ADR-007)', () => {
  const comMembro = (role: string) => {
    db.setTableResult('user_roles', { data: null, error: null });
    db.setTableResult('workspace_members', { data: { role }, error: null });
  };

  it('admin da equipe é admin, como no servidor', async () => {
    comMembro('admin');
    expect((await getUserRole('u', 'ws'))?.role_key).toBe('workspace_admin');
  });

  it('editor e viewer mantêm a própria chave', async () => {
    comMembro('viewer');
    expect((await getUserRole('u', 'ws'))?.role_key).toBe('viewer');
  });

  it('workspace_admin escrito só na equipe não promove', async () => {
    comMembro('workspace_admin');
    expect(await getUserRole('u', 'ws')).toBeNull();
  });

  it('papel fora do catálogo não tem permissão', async () => {
    comMembro('qualquer');
    db.setTableResult('roles', { data: null, error: null });
    expect((await getUserPermissions('u', 'ws')).size).toBe(0);
  });
});

describe('menu não exige permissão que o banco não tem', () => {
  it('ferramentas e MCP aparecem para não admin', () => {
    expect(podeVerRota('/tools', () => false)).toBe(true);
    expect(podeVerRota('/mcp-servers', () => false)).toBe(true);
  });
});

describe('erro de consulta não vira lista vazia', () => {
  const erro = { data: null, error: { message: 'boom' } };

  it('dashboard', async () => {
    db.setTableResult('agents', erro);
    await expect(listAgentsForDashboard()).rejects.toMatchObject({ message: 'boom' });
  });

  it('trilha de auditoria', async () => {
    db.setTableResult('audit_log_safe', erro);
    await expect(listAuditEntries()).rejects.toMatchObject({ message: 'boom' });
  });
});

describe('random recall', () => {
  // Caminho em variável: o módulo da edge importa tipos por URL, que o `tsc` do app não resolve.
  const modulo = '../../supabase/functions/_shared/memory-tiers';

  it('grava o evento com o nome que o card de métricas filtra', async () => {
    const { pickRandomRecall } = await import(/* @vite-ignore */ modulo);
    db.setTableResult('agent_memories_v2', {
      data: [{ id: 'm1', content: 'lembrança', memory_type: 'fact' }],
      error: null,
    });
    const item = await pickRandomRecall(db.client, 'a1', 1, { workspaceId: 'ws' });
    expect(item?.content).toBe('[recall aleatório] lembrança');
    expect(db.calls.insert).toHaveBeenCalledWith(
      expect.objectContaining({ event_type: 'random_recall', workspace_id: 'ws' }),
    );
  });

  it('a pesquisa do oráculo chama o recall', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'supabase/functions/oracle-research/index.ts'),
      'utf-8',
    );
    expect(src).toMatch(/await pickRandomRecall\(/);
  });
});

describe('doc-ocr', () => {
  const src = readFileSync(resolve(process.cwd(), 'supabase/functions/doc-ocr/index.ts'), 'utf-8');

  it('busca a URL do usuário só pelo guarda anti-SSRF', () => {
    expect(src).toMatch(/fetchPublic\(image_url/);
    expect(src).not.toMatch(/fetch\(image_url\)/);
  });

  it('não espalha a imagem inteira na pilha, confere orçamento e registra consumo', () => {
    expect(src).not.toMatch(/fromCharCode\(\.\.\.new Uint8Array/);
    expect(src).toMatch(/rpc\('check_budget'/);
    expect(src).toMatch(/from\('usage_records'\)\.insert/);
  });
});
