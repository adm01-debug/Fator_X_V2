/**
 * Timeline do Super Cérebro: falha de leitura não pode virar "Sem eventos recentes".
 */
import { describe, it, expect, vi } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('temporal-timeline').client };
});
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));

import { listRecentMemoryEvents } from '@/services/temporalKnowledgeService';

const db = getSharedSupabaseMock('temporal-timeline');

describe('listRecentMemoryEvents', () => {
  it('propaga o erro da consulta', async () => {
    db.setTableResult('agent_memories', { data: null, error: { message: 'permission denied' } });
    await expect(listRecentMemoryEvents(30)).rejects.toThrow('permission denied');
  });
});
