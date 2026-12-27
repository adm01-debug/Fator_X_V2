// "Arquivar" no decaimento de conhecimento era um DELETE definitivo.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('decaimento').client };
});

import { archiveDecayedItems, detectKnowledgeDecay } from '@/services/knowledgeDecayService';
import { forgetMemory } from '@/services/memoryService';

const db = getSharedSupabaseMock('decaimento');

beforeEach(() => db.reset());

describe('arquivar memória decaída', () => {
  it('marca como arquivada em vez de apagar e conta o que mudou de fato', async () => {
    db.setTableResult('agent_memories', { data: [{ id: 'm1' }] });

    await expect(archiveDecayedItems(['m1', 'm2'])).resolves.toBe(1);

    expect(db.calls.delete).not.toHaveBeenCalled();
    expect(db.calls.update).toHaveBeenCalledWith({
      tier: 'archive',
      expires_at: expect.any(String),
    });
  });

  it('nenhuma linha alterada (RLS) não vira sucesso', async () => {
    db.setTableResult('agent_memories', { data: [] });
    await expect(archiveDecayedItems(['m1'])).rejects.toThrow('Nenhuma memória foi arquivada');
  });

  it('a análise ignora o que já foi arquivado', async () => {
    db.setTableResult('agent_memories', { data: [] });
    await detectKnowledgeDecay();
    expect(db.calls.or).toHaveBeenCalledWith(
      expect.stringMatching(/^expires_at\.is\.null,expires_at\.gt\./),
    );
  });
});

describe('esquecer memória', () => {
  it('não reporta sucesso se a linha continua lá', async () => {
    db.setFunctionResult('memory-tools', { data: { success: true } });
    db.setTableResult('agent_memories', { data: { id: 'm1' } });
    await expect(forgetMemory('m1')).rejects.toThrow('não foi removida');

    db.setTableResult('agent_memories', { data: null });
    await expect(forgetMemory('m1')).resolves.toEqual({ success: true });
  });
});
