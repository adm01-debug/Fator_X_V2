/**
 * Update/delete barrado pela RLS volta sem erro e com zero linhas. Aqui isso é falha:
 * a tela não pode anunciar que excluiu ou alterou o que continua no banco.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarBanco } from './lote2-d2-banco-falso';

const h = vi.hoisted(() => ({
  banco: null as unknown as ReturnType<typeof import('./lote2-d2-banco-falso').criarBanco>,
}));

vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/agentService', () => ({ getWorkspaceId: async () => 'ws-ativo' }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) } },
}));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (t: string) => h.banco.from(t),
    rpc: async () => ({ data: null, error: null }),
  },
}));

h.banco = criarBanco();
const { banco } = h;

import { deletePlaybook, togglePlaybook } from '@/services/incidentService';
import { deleteCollection, deleteDocument } from '@/services/knowledgeService';
import { deleteNote } from '@/services/notesService';
import { removeMCPServer } from '@/lib/mcp/mcpRegistry';
import { replayForkService } from '@/services/replayForkService';
import { archiveDecayedItems } from '@/services/knowledgeDecayService';
import { mergeEntitiesManually } from '@/services/entityResolutionService';

beforeEach(() => banco.limpar());

describe('zero linhas afetadas não é sucesso', () => {
  it.each<[string, string, 'update' | 'delete', () => Promise<unknown>]>([
    ['excluir playbook', 'incident_playbooks', 'delete', () => deletePlaybook('p1')],
    ['ligar/desligar playbook', 'incident_playbooks', 'update', () => togglePlaybook('p1', false)],
    ['excluir coleção', 'collections', 'delete', () => deleteCollection('c1')],
    ['excluir documento', 'documents', 'delete', () => deleteDocument('d1')],
    ['excluir nota', 'notebook_notes', 'delete', () => deleteNote('n1')],
    ['remover servidor MCP', 'mcp_servers', 'delete', () => removeMCPServer('m1')],
  ])('%s', async (_nome, tabela, op, agir) => {
    banco.responder(tabela, op, { data: [] });
    await expect(agir()).rejects.toThrow(/permissão/);

    banco.limpar();
    await expect(agir()).resolves.toBeUndefined();
  });

  it('documento que não pôde ser apagado mantém os trechos', async () => {
    banco.responder('documents', 'delete', { data: [] });
    await expect(deleteDocument('d1')).rejects.toThrow();
    expect(banco.chamadas.some((c) => c.tabela === 'chunks')).toBe(false);
  });

  it('apagar a coleção leva os trechos dos documentos dela', async () => {
    banco.responder('documents', 'select', { data: [{ id: 'd1' }, { id: 'd2' }] });
    await deleteCollection('c1');
    const chunks = banco.chamadas.find((c) => c.tabela === 'chunks');
    expect(chunks).toMatchObject({ op: 'delete' });
    expect(chunks?.filtros).toContainEqual(['in', 'document_id', ['d1', 'd2']]);
  });

  it('fork que não saiu do banco devolve false', async () => {
    banco.responder('replay_forks', 'delete', { data: [] });
    await expect(replayForkService.remove('f1')).resolves.toBe(false);
  });

  it('memórias: arquiva sem apagar e conta o que o banco aceitou, não o que foi pedido', async () => {
    banco.responder('agent_memories', 'update', { data: [{ id: 'm1' }] });
    await expect(archiveDecayedItems(['m1', 'm2', 'm3'])).resolves.toBe(1);
    await expect(
      mergeEntitiesManually({ canonicalId: 'm0', canonicalContent: 'x', duplicateIds: ['m1', 'm2'] }),
    ).resolves.toEqual({ updated: false, deleted: 1 });
    const gravacoes = banco.chamadas.filter(
      (c) => c.tabela === 'agent_memories' && c.op !== 'select',
    );
    expect(gravacoes.map((c) => c.op)).toEqual(['update', 'update']);
    expect(gravacoes[0].payload).toEqual({ tier: 'archive', expires_at: expect.any(String) });
  });

  it('canônica inacessível não leva as duplicatas junto', async () => {
    banco.responder('agent_memories', 'update', { data: [] });
    await expect(
      mergeEntitiesManually({
        canonicalId: 'm0', canonicalContent: 'novo', originalContent: 'velho', duplicateIds: ['m1'],
      }),
    ).rejects.toThrow('canônica');
    expect(banco.chamadas).toHaveLength(1);
  });
});
