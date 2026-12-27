/**
 * Skills e vínculos de template: toda linha nova nasce com o inquilino que a RLS exige, e nenhuma
 * leitura depende de embed sem FK (PGRST200).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

const { getWorkspaceId } = vi.hoisted(() => ({ getWorkspaceId: vi.fn() }));

vi.mock('@/integrations/supabase/client', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabase: m.getSharedSupabaseMock('d3-skills', { id: 'u1' }).client };
});
vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('d3-skills', { id: 'u1' }).client };
});
vi.mock('@/lib/agentService', () => ({ getWorkspaceId: () => getWorkspaceId() }));

import { bulkInstallSkills, getInstalledSkills, publishSkill } from '@/services/skillsRegistryService';
import { fetchInstalledSkills, fetchSkillbookImpact } from '@/services/skillbookAuditService';
import {
  addManualTemplateSkillLink,
  bulkRestoreAllRemovals,
  bulkRestoreTemplateSkillLinks,
  rebuildTemplateSkillLinks,
  removeTemplateSkillLink,
  restoreTemplateSkillLink,
} from '@/services/templateSkillLinkService';

const db = getSharedSupabaseMock('d3-skills', { id: 'u1' });
const selects = () => db.calls.select.mock.calls.map(([colunas]) => String(colunas));

beforeEach(() => {
  db.reset();
  getWorkspaceId.mockResolvedValue('ws-ativo');
});

describe('skillsRegistryService', () => {
  it('instala a skill no workspace do agente, com o usuário que instalou', async () => {
    db.setTableResult('agents', { data: { workspace_id: 'ws-do-agente' } });
    db.setTableResult('agent_installed_skills', { data: [{ skill_id: 's1' }] });

    await expect(bulkInstallSkills('a1', ['s1'])).resolves.toMatchObject({ installed: ['s1'] });

    expect(db.calls.upsert.mock.calls[0][0]).toEqual([
      { workspace_id: 'ws-do-agente', user_id: 'u1', agent_id: 'a1', skill_id: 's1' },
    ]);
  });

  it('não instala em agente que o usuário não enxerga', async () => {
    db.setTableResult('agents', { data: null });
    await expect(bulkInstallSkills('a1', ['s1'])).rejects.toThrow('Agente não encontrado');
    expect(db.calls.upsert).not.toHaveBeenCalled();
  });

  it('lista as instaladas sem embed, na ordem de instalação', async () => {
    db.setTableResult('agent_installed_skills', { data: [{ skill_id: 's2' }, { skill_id: 's1' }] });
    db.setTableResult('skill_registry', { data: [{ id: 's1', name: 'Um' }, { id: 's2', name: 'Dois' }] });

    const skills = await getInstalledSkills('a1');

    expect(skills.map((s) => s.name)).toEqual(['Dois', 'Um']);
    expect(selects().join()).not.toContain('skill_registry(');
  });

  it('publica com autor e workspace', async () => {
    db.setTableResult('skill_registry', { data: { id: 's9' } });
    await publishSkill({
      name: 'Nova', slug: 'nova', description: 'd', version: '1.0.0', author: 'a', category: 'tools',
      tags: [], skill_config: {}, is_verified: true, is_public: false,
    });
    expect(db.calls.insert.mock.calls[0][0][0]).toMatchObject({
      workspace_id: 'ws-ativo',
      created_by: 'u1',
      is_verified: false,
    });
  });
});

describe('skillbookAuditService', () => {
  it('resolve agente e skill em leituras separadas', async () => {
    db.setTableResult('agent_installed_skills', {
      data: [{ id: 'i1', agent_id: 'a1', skill_id: 's1', installed_at: '2026-12-01', version: 2 }],
    });
    db.setTableResult('agents', { data: [{ id: 'a1', name: 'Vendas' }] });
    db.setTableResult('skill_registry', {
      data: [{ id: 's1', name: 'Prospecção', category: 'tools', version: '1.2.0', is_verified: true }],
    });

    const [linha] = await fetchInstalledSkills();

    expect(linha).toMatchObject({
      agent_name: 'Vendas', skill_name: 'Prospecção', skill_version: '1.2.0', is_verified: true,
    });
    expect(selects().join()).not.toMatch(/agents\(|skill_registry\(/);
  });

  it('taxa de erro é erros sobre pedidos: 70 em 200 dá 35%', async () => {
    db.setTableResult('agent_installed_skills', {
      data: [{ id: 'i1', agent_id: 'a1', skill_id: 's1', installed_at: '2026-12-01', version: 1 }],
    });
    db.setTableResult('agent_usage', {
      data: [
        { agent_id: 'a1', requests: 100, error_count: 20, date: '2026-12-01' },
        { agent_id: 'a1', requests: 100, error_count: 50, date: '2026-12-02' },
      ],
    });

    const [impacto] = await fetchSkillbookImpact();

    expect(impacto.totalExecutions).toBe(200);
    expect(impacto.errorRate).toBeCloseTo(0.35);
  });
});

describe('templateSkillLinkService', () => {
  it('vínculo manual leva workspace e usuário', async () => {
    await addManualTemplateSkillLink('tpl', 's1');
    expect(db.calls.upsert.mock.calls[0][0]).toMatchObject({
      workspace_id: 'ws-ativo', user_id: 'u1', template_id: 'tpl', skill_id: 's1', origin: 'manual',
    });
  });

  it('o rebuild carimba as linhas e só limpa o workspace que regrava', async () => {
    db.setTableResult('skill_registry', {
      data: [{
        id: 's1', name: 'Prospecção Outbound', slug: 'prospeccao-outbound',
        description: 'Leads, cadências de e-mail e qualificação de prospects.',
        tags: ['vendas', 'crm', 'leads', 'prospecção', 'outbound'],
        category: 'sales', department: 'vendas', install_count: 1, is_public: true,
      }],
    });

    await rebuildTemplateSkillLinks();

    const linhas = db.calls.upsert.mock.calls.flatMap(([lote]) => lote as Record<string, unknown>[]);
    expect(linhas.length).toBeGreaterThan(0);
    for (const linha of linhas) {
      expect(linha).toMatchObject({ workspace_id: 'ws-ativo', user_id: 'u1' });
    }
    expect(db.calls.eq).toHaveBeenCalledWith('workspace_id', 'ws-ativo');
  });

  it('restauração devolve o que o banco mudou, não o que foi pedido', async () => {
    db.setTableResult('template_skill_links', { data: [{ skill_id: 's1' }] });
    await expect(bulkRestoreTemplateSkillLinks('tpl', ['s1', 's2', 's3'])).resolves.toBe(1);
  });

  it('zero linha alterada vira erro em vez de aviso de sucesso', async () => {
    db.setTableResult('template_skill_links', { data: [] });
    await expect(restoreTemplateSkillLink('tpl', 's1')).rejects.toThrow('Nenhum vínculo foi restaurado');
    await expect(removeTemplateSkillLink('tpl', 's1')).rejects.toThrow('Nenhum vínculo foi removido');

    const dia = {
      dayKey: '2026-12-26', dayLabel: 'Hoje',
      entries: [{
        kind: 'unlinked' as const, templateId: 'tpl', templateName: 'Vendas', skillId: 's1',
        skillName: 'S1', reason: '', actorId: null, actorLabel: null, at: null, timeLabel: null,
      }],
    };
    await expect(bulkRestoreAllRemovals([dia])).resolves.toMatchObject({
      restored: 0,
      failures: [{ templateId: 'tpl', kind: 'permission' }],
    });
  });
});
