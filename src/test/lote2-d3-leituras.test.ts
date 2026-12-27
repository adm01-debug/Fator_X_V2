/**
 * Leituras que mentiam: erro virava zero, recorte virava total. E os carimbos de skill harvest,
 * ferramenta e monitoramento sintético.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Linha = Record<string, unknown>;
const { banco } = vi.hoisted(() => ({
  banco: {
    tabelas: {} as Record<string, Record<string, unknown>[]>,
    erros: {} as Record<string, string>,
    gravadas: [] as Record<string, unknown>[],
    filtros: [] as Array<[string, unknown]>,
  },
}));

vi.mock('@/integrations/supabase/externalClient', () => {
  const builder = (tabela: string) => {
    const resposta = (linhas: Linha[] = banco.tabelas[tabela] ?? []) => {
      const mensagem = banco.erros[tabela];
      return mensagem
        ? { data: null, error: { message: mensagem }, count: null }
        : { data: linhas, error: null, count: (banco.tabelas[tabela] ?? []).length };
    };
    const b: Record<string, unknown> = {};
    for (const metodo of ['select', 'order', 'limit', 'gte', 'not', 'delete']) b[metodo] = () => b;
    b.eq = (coluna: string, valor: unknown) => {
      banco.filtros.push([coluna, valor]);
      return b;
    };
    for (const metodo of ['insert', 'upsert']) {
      b[metodo] = (linha: Linha) => {
        banco.gravadas.push(linha);
        return b;
      };
    }
    b.range = async (de: number, ate: number) => resposta((banco.tabelas[tabela] ?? []).slice(de, ate + 1));
    b.single = async () => ({ ...resposta(), data: banco.gravadas.at(-1) ?? null });
    b.maybeSingle = async () => ({ ...resposta(), data: banco.tabelas[tabela]?.[0] ?? null });
    b.then = (ok: (v: unknown) => unknown) => Promise.resolve(resposta()).then(ok);
    return b;
  };
  return { supabaseExternal: { from: builder } };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) } },
}));
vi.mock('@/lib/agentService', () => ({ getWorkspaceId: async () => 'ws-ativo' }));
vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/services/skillClassificationTimelineService', () => ({
  fetchClassificationTimeline: async () => [],
}));
vi.mock('@/services/thresholdCalibrationService', () => ({ fetchThresholdCalibrations: async () => [] }));

import {
  getDepartmentCoverage,
  loadHarvestCheckpoint,
  saveHarvestCheckpoint,
} from '@/services/skillHarvestService';
import { fetchSkillObservability } from '@/services/skillObservabilityService';
import { addAllowedCountry, addIpWhitelist } from '@/services/accessControlService';
import { createSyntheticCheck } from '@/services/syntheticService';
import { getTemporalSnapshot } from '@/services/temporalKnowledgeService';
import { createToolIntegration } from '@/services/toolsService';
import { exportNotebookToVault, VAULT_MAX_NOTES } from '@/services/vaultSyncService';

const DIA = 86_400_000;

beforeEach(() => {
  banco.tabelas = {};
  banco.erros = {};
  banco.gravadas = [];
  banco.filtros = [];
  localStorage.clear();
});

describe('ponto de retomada da varredura', () => {
  it('grava com workspace e usuário e confirma que o servidor aceitou', async () => {
    await expect(saveHarvestCheckpoint(['org/repo'], 40, 100)).resolves.toBe(true);
    expect(banco.gravadas[0]).toMatchObject({ workspace_id: 'ws-ativo', user_id: 'u1', file_offset: 40 });
  });

  it('avisa quem chamou quando o servidor recusa', async () => {
    banco.erros.skill_harvest_checkpoints = 'row-level security';
    await expect(saveHarvestCheckpoint(['org/repo'], 40, 100)).resolves.toBe(false);
  });

  it('retoma só o próprio ponto, não o do colega de workspace', async () => {
    banco.tabelas.skill_harvest_checkpoints = [
      { file_offset: 7, total_files: 9, updated_at: new Date().toISOString() },
    ];
    await expect(loadHarvestCheckpoint(['org/repo'])).resolves.toMatchObject({ offset: 7 });
    expect(banco.filtros).toContainEqual(['user_id', 'u1']);
  });
});

describe('erro de leitura não vira medição', () => {
  it('cobertura por departamento', async () => {
    banco.erros.skill_registry = 'fora do ar';
    await expect(getDepartmentCoverage()).rejects.toThrow('fora do ar');
  });

  it.each(['agent_memories', 'chunks'])('retrato temporal com falha em %s', async (tabela) => {
    banco.erros[tabela] = 'fora do ar';
    await expect(getTemporalSnapshot('7d')).rejects.toThrow('fora do ar');
  });
});

describe('recorte não vira total', () => {
  it('a fila de curadoria conta todos os pendentes, inclusive o mais antigo', async () => {
    banco.tabelas.skill_reclassification_reviews = Array.from({ length: 620 }, (_, i) => ({
      id: `r${i}`, status: 'pendente', source: 'ia', confidence: 0.5,
      created_at: new Date(Date.now() - (i === 619 ? 180 : 1) * DIA).toISOString(),
    }));
    const { queue } = await fetchSkillObservability();
    expect(queue.pending).toBe(620);
    expect(queue.oldestPendingDays).toBe(180);
  });

  it('o vault leva todas as notas do notebook', async () => {
    banco.tabelas.notebook_notes = Array.from({ length: 1200 }, (_, i) => ({
      id: `nota-${i}`, title: `Nota ${i}`, body_md: '', tags: [],
    }));
    const { default: JSZip } = await import('jszip');
    const arquivo = vi.spyOn(JSZip.prototype, 'file');
    await exportNotebookToVault('nb', 'Meu notebook');
    const manifesto = arquivo.mock.calls.find(([nome]) => nome === '_vault.json');
    expect(JSON.parse(String(manifesto?.[1])).notes).toBe(1200);
    arquivo.mockRestore();
  });

  it('acima do teto o vault é recusado em vez de sair pela metade', async () => {
    banco.tabelas.notebook_notes = Array.from({ length: VAULT_MAX_NOTES }, (_, i) => ({ id: `${i}` }));
    await expect(exportNotebookToVault('nb', 'Meu notebook')).rejects.toThrow('exportação abortada');
  });
});

describe('membro que não é admin consegue gravar', () => {
  it('ferramenta leva o usuário', async () => {
    await createToolIntegration({ workspaceId: 'ws1', name: 'n', description: 'd', type: 'api' });
    expect(banco.gravadas[0]).toMatchObject({ workspace_id: 'ws1', user_id: 'u1' });
  });

  it('IP e país liberados levam o usuário', async () => {
    await addIpWhitelist('ws1', '10.0.0.1');
    await addAllowedCountry('ws1', 'br');
    expect(banco.gravadas).toHaveLength(2);
    for (const linha of banco.gravadas) {
      expect(linha).toMatchObject({ workspace_id: 'ws1', user_id: 'u1' });
    }
  });

  it('checagem sintética leva o usuário', async () => {
    await createSyntheticCheck({
      workspace_id: 'ws1', name: 'n', target: 'health', interval_minutes: 5, expected_status_max_ms: 1000,
    });
    expect(banco.gravadas[0]).toMatchObject({ workspace_id: 'ws1', user_id: 'u1', created_by: 'u1' });
  });
});
