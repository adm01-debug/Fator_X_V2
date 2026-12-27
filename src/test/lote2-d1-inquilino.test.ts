/**
 * Toda linha criada pela tela nasce com `workspace_id` e `user_id`: as policies de INSERT exigem
 * os dois e recusavam 100% destes caminhos. A linha filha usa o workspace do registro pai.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

const db = getSharedSupabaseMock('lote2-d1-inquilino');
vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('lote2-d1-inquilino').client };
});
vi.mock('@/integrations/supabase/client', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabase: m.getSharedSupabaseMock('lote2-d1-inquilino').client };
});
vi.mock('@/lib/agentService', () => ({ getWorkspaceId: async () => 'ws-ativo' }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { createAgentVersion } from '@/services/agentsService';
import { alertRulesService, makeRuleFromTemplate, ALERT_RULE_TEMPLATES } from '@/services/alertRulesService';
import { appendMessage, clearThread, deleteMessagesAfter, getOrCreateThread } from '@/services/chatThreadService';
import { createCredential, revokeCredential } from '@/services/credentialVaultService';
import { uploadDocument } from '@/services/documentIngestionService';
import { createFreezeWindow as criarFreezeDaMudanca } from '@/services/changeManagementService';
import { initiateHandoff } from '@/services/agentHandoffService';
import { createDeal, moveDealToStage } from '@/services/crmService';

const DO_AGENTE = { workspace_id: 'ws-do-agente', user_id: 'u1' };
const inseridos = () => db.calls.insert.mock.calls.map(([linha]) => linha as Record<string, unknown>);

beforeEach(() => {
  db.reset();
  db.setUser({ id: 'u1' });
  db.setTableResult('agents', { data: { workspace_id: 'ws-do-agente' }, error: null });
});

describe('linhas filhas do agente nascem no workspace dele', () => {
  it('versão do agente', async () => {
    db.setTableResult('agent_versions', { data: { version: 3 }, error: null });
    await createAgentVersion({
      agentId: 'a1',
      model: null,
      persona: null,
      mission: null,
      config: {},
      change_summary: 'x',
    });
    expect(inseridos()[0]).toMatchObject({ ...DO_AGENTE, agent_id: 'a1', version: 4 });
  });

  it('conversa e mensagem', async () => {
    db.setTableResult('chat_threads', { data: null, error: null });
    await getOrCreateThread('a1');
    expect(inseridos()[0]).toMatchObject({ ...DO_AGENTE, agent_id: 'a1' });

    db.setTableResult('chat_threads', { data: { workspace_id: 'ws-da-conversa' }, error: null });
    db.setTableResult('chat_messages', { data: { id: 'm1' }, error: null });
    await expect(appendMessage({ threadId: 't1', role: 'user', content: 'oi' })).resolves.toBe('m1');
    expect(inseridos()[1]).toMatchObject({ workspace_id: 'ws-da-conversa', user_id: 'u1' });
  });

  it('handoff', async () => {
    db.setTableResult('workflow_handoffs', { data: { id: 'h1' }, error: null });
    await initiateHandoff({
      sourceAgentId: 'a1',
      targetAgentId: 'a2',
      reason: 'specialization',
      context: { messages: [], state: {} },
    });
    expect(inseridos()[0]).toMatchObject(DO_AGENTE);
  });

  it('regra de alerta nova', async () => {
    const regra = makeRuleFromTemplate(ALERT_RULE_TEMPLATES[0], 'a1', null);
    db.setTableResult('alert_rules', { data: null, error: null });
    await alertRulesService.upsert(null, 'a1', regra);
    expect(db.calls.upsert.mock.calls[0][0]).toMatchObject(DO_AGENTE);
  });

  it('regra de alerta existente mantém o inquilino e o autor', async () => {
    const regra = makeRuleFromTemplate(ALERT_RULE_TEMPLATES[0], 'a1', null);
    db.setTableResult('alert_rules', {
      data: { workspace_id: 'ws-original', user_id: 'autor' },
      error: null,
    });
    await alertRulesService.upsert(null, 'a1', regra);
    expect(db.calls.upsert.mock.calls[0][0]).toMatchObject({
      workspace_id: 'ws-original',
      user_id: 'autor',
    });
  });
});

describe('alertas: falha e recusa aparecem', () => {
  it('erro de leitura sobe em vez de virar lista vazia', async () => {
    db.setTableResult('alert_rules', { data: null, error: { message: 'permission denied' } });
    await expect(alertRulesService.list(null, 'a1')).rejects.toMatchObject({
      message: 'permission denied',
    });
  });

  it('pausar e remover falham quando a RLS filtra a linha', async () => {
    db.setTableResult('alert_rules', { data: [], error: null });
    await expect(alertRulesService.toggle(null, 'a1', 'r1', false)).rejects.toThrow('permissão');
    await expect(alertRulesService.remove(null, 'a1', 'r1')).rejects.toThrow('permissão');
  });
});

describe('histórico do chat: limpar e refazer dizem se o banco mudou', () => {
  it('sobrou mensagem depois do delete: não limpou', async () => {
    db.setTableResult('chat_messages', { data: null, count: 2, error: null });
    await expect(clearThread('t1')).resolves.toBe(false);
    db.setTableResult('chat_messages', { data: null, count: 0, error: null });
    await expect(clearThread('t1')).resolves.toBe(true);
  });

  it('o corte do retry usa a hora gravada no banco', async () => {
    db.setTableResult('chat_messages', {
      data: { created_at: '2026-12-27T10:00:05.000Z' },
      count: 0,
      error: null,
    });
    await expect(deleteMessagesAfter('t1', 'm1')).resolves.toBe(true);
    expect(db.calls.gt).toHaveBeenCalledWith('created_at', '2026-12-27T10:00:05.000Z');
  });
});

describe('cofre de credenciais', () => {
  const entrada = {
    name: 'API',
    credential_type: 'api_key' as const,
    service_name: 'x',
    data: { api_key: 'valor' },
  };

  it('grava com inquilino e autor, e a trilha também', async () => {
    db.setRpcResult('vault_create_credential', { data: 'vault:1', error: null });
    db.setTableResult('credential_vault', {
      data: { id: 'c1', workspace_id: 'ws-ativo' },
      error: null,
    });
    await createCredential(entrada);
    expect(inseridos()).toHaveLength(2);
    for (const linha of inseridos()) {
      expect(linha).toMatchObject({ workspace_id: 'ws-ativo', user_id: 'u1' });
    }
  });

  it('sem sessão não cria segredo órfão no Vault', async () => {
    db.setUser(null);
    await expect(createCredential(entrada)).rejects.toThrow('Sessão expirada');
    expect(db.calls.rpc).not.toHaveBeenCalled();
  });

  it('revogar falha quando nenhuma linha mudou', async () => {
    db.setTableResult('credential_vault', { data: [], error: null });
    await expect(revokeCredential('c1')).rejects.toThrow('permissão');
  });
});

it('upload de documento nasce no workspace do notebook', async () => {
  db.setTableResult('collections', { data: { workspace_id: 'ws-do-notebook' }, error: null });
  db.setTableResult('document_ingestions', { data: { id: 'i1' }, error: null });
  const arquivo = new File(['conteudo'], 'a.pdf', { type: 'application/pdf' });
  Object.defineProperty(arquivo, 'arrayBuffer', { value: async () => new ArrayBuffer(8) });
  await uploadDocument(arquivo, { collectionId: 'n1' });
  expect(inseridos()[0]).toMatchObject({
    workspace_id: 'ws-do-notebook',
    user_id: 'u1',
    collection_id: 'n1',
  });
});

it('janela de congelamento manda `title`, que é obrigatório no banco', async () => {
  db.setTableResult('freeze_windows', { data: { id: 'f1' }, error: null });
  await criarFreezeDaMudanca({
    workspace_id: 'ws1',
    name: 'Natal',
    reason: null,
    starts_at: '2026-12-24',
    ends_at: '2026-12-26',
    allow_emergency: true,
  });
  expect(inseridos()[0]).toMatchObject({ title: 'Natal', name: 'Natal', created_by: 'u1' });
});

describe('CRM', () => {
  it('negócio nasce com inquilino e autor', async () => {
    db.setTableResult('crm_deals', { data: { id: 'd1', title: 'A' }, error: null });
    await createDeal({ title: 'A' });
    expect(inseridos()[0]).toMatchObject({ workspace_id: 'ws-ativo', user_id: 'u1' });
  });

  it('mover negócio recusado pela RLS não registra atividade', async () => {
    db.setTableResult('crm_deals', { data: [], error: null });
    await expect(moveDealToStage('d1', 's2')).rejects.toThrow('permissão');
    expect(db.calls.insert).not.toHaveBeenCalled();
  });
});
