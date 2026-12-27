/**
 * ═══════════════════════════════════════════════════════════════
 * RLS Persona Tests — Cross-Tenant Isolation
 * ═══════════════════════════════════════════════════════════════
 * Validates that Row-Level Security policies prevent data leakage
 * across users/workspaces and that sensitive tables (secrets,
 * audit_log, api_keys) cannot be read directly.
 *
 * Opt-in: requires SUPABASE_SERVICE_ROLE_KEY in env.
 *
 * A suíte roda contra o projeto real, então NENHUM caso pode deixar linha em `audit_log_v2`,
 * que é a trilha de auditoria e não se apaga (em 27/12/2026 as 803 linhas dela eram daqui:
 * 608 da RPC e 195 do gatilho no agente que a Alice criava). As regras que evitam isso:
 *   - registro de apoio é criado pela service_role: sem `auth.uid()` o gatilho não audita;
 *   - para provar que uma escrita é ACEITA pela permissão, manda-se um valor nulo em coluna
 *     obrigatória: o Postgres só chega ao 23502 depois de a RLS e o GRANT deixarem passar, e
 *     a transação inteira é desfeita. Permissão negada é 42501.
 * As duas premissas, e a gravação de verdade, são provadas sem produção em
 * `tests/sql/rls-trilha-e-segredos/run.sh`.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  RLS_TESTS_ENABLED,
  RLS_SKIP_REASON,
  createTestUser,
  deleteTestUser,
  getServiceClient,
  type TestUser,
} from './setup';

/** Recusa por NOT NULL: a permissão deixou passar e a linha não ficou. */
const NOT_NULL = '23502';
/** Recusa por RLS ou GRANT. */
const SEM_PERMISSAO = '42501';

const d = RLS_TESTS_ENABLED ? describe : describe.skip;

if (!RLS_TESTS_ENABLED) {
  // eslint-disable-next-line no-console
  console.warn(`⚠️  ${RLS_SKIP_REASON}`);
}

d('RLS Personas — cross-tenant isolation', () => {
  let alice: TestUser;
  let bob: TestUser;
  let aliceWorkspaceId: string;
  let aliceAgentId: string;
  let aliceSecretId: string;

  beforeAll(async () => {
    alice = await createTestUser('alice');
    bob = await createTestUser('bob');

    // Desde 20261213210000_cadastro_novo_sem_admin o cadastro não cria workspace nem dá papel:
    // o workspace da Alice é concedido pela plataforma (service_role), como faria um admin.
    // Enquanto a migration não estiver aplicada, o gatilho antigo ainda cria um; reaproveita.
    const service = getServiceClient();
    const { data: legacy } = await service
      .from('workspaces')
      .select('id')
      .eq('owner_id', alice.id)
      .maybeSingle();
    if (legacy?.id) {
      aliceWorkspaceId = legacy.id as string;
    } else {
      const { data: ws, error: wsError } = await service
        .from('workspaces')
        .insert({ name: 'alice-ws', owner_id: alice.id })
        .select('id')
        .single();
      expect(wsError, `service cria o workspace da Alice: ${wsError?.message}`).toBeNull();
      aliceWorkspaceId = (ws as { id: string }).id;
      const { error: memberError } = await service
        .from('workspace_members')
        .insert({ workspace_id: aliceWorkspaceId, user_id: alice.id, role: 'admin' });
      expect(memberError, `service vincula a Alice: ${memberError?.message}`).toBeNull();
    }
    expect(aliceWorkspaceId, 'Alice workspace must be provisioned').toBeTruthy();

    // Apoio criado pela service_role: pela Alice, o gatilho de auditoria gravaria na trilha.
    const { data: agent, error } = await service
      .from('agents')
      .insert({
        name: 'alice-agent',
        user_id: alice.id,
        workspace_id: aliceWorkspaceId,
        config: {},
      })
      .select('id')
      .single();
    expect(error, `service cria o agente da Alice: ${error?.message}`).toBeNull();
    aliceAgentId = (agent as { id: string }).id;

    const { data: segredo, error: segredoError } = await service
      .from('workspace_secrets')
      .insert({ workspace_id: aliceWorkspaceId, key_name: 'RLS_TEST', key_value: 'valor-de-teste' })
      .select('id')
      .single();
    expect(segredoError, `service cria o segredo da Alice: ${segredoError?.message}`).toBeNull();
    aliceSecretId = (segredo as { id: string }).id;
  }, 30_000);

  afterAll(async () => {
    if (aliceSecretId) await getServiceClient().from('workspace_secrets').delete().eq('id', aliceSecretId);
    if (alice?.id) await deleteTestUser(alice.id);
    if (bob?.id) await deleteTestUser(bob.id);
  });

  it('agents — Alice lê o próprio agente e pode criar; ninguém cria em nome dela', async () => {
    const { data, error } = await alice.client.from('agents').select('id').eq('id', aliceAgentId);
    expect(error).toBeNull();
    expect(data ?? []).toHaveLength(1);

    const nova = { name: null, user_id: alice.id, workspace_id: aliceWorkspaceId };
    const { error: daAlice } = await alice.client.from('agents').insert(nova);
    expect(daAlice?.code, `Alice should create her own agent: ${daAlice?.message}`).toBe(NOT_NULL);
    const { error: doBob } = await bob.client.from('agents').insert(nova);
    expect(doBob?.code).toBe(SEM_PERMISSAO);
  });

  it('agents — Bob cannot SELECT Alice agents', async () => {
    const { data, error } = await bob.client
      .from('agents')
      .select('id')
      .eq('id', aliceAgentId);
    expect(error).toBeNull();
    expect(data ?? []).toHaveLength(0);
  });

  it('agents — Bob cannot UPDATE Alice agent', async () => {
    const { data, error } = await bob.client
      .from('agents')
      .update({ name: 'pwned' })
      .eq('id', aliceAgentId)
      .select('id');
    // Either RLS blocks (error) or rows returned is 0 (silent no-op).
    expect(error !== null || (data ?? []).length === 0).toBe(true);
  });

  it('agents — Bob cannot DELETE Alice agent', async () => {
    const { data, error } = await bob.client
      .from('agents')
      .delete()
      .eq('id', aliceAgentId)
      .select('id');
    expect(error !== null || (data ?? []).length === 0).toBe(true);

    // Confirm via service role that the agent still exists.
    const { data: stillThere } = await getServiceClient()
      .from('agents')
      .select('id')
      .eq('id', aliceAgentId)
      .maybeSingle();
    expect(stillThere?.id).toBe(aliceAgentId);
  });

  it('workspace_secrets — só a dona do workspace lê a linha', async () => {
    const ler = (quem: TestUser) =>
      quem.client.from('workspace_secrets').select('id').eq('workspace_id', aliceWorkspaceId);
    const { data: aliceData, error: aliceErr } = await ler(alice);
    expect(aliceErr).toBeNull();
    expect(aliceData).toEqual([{ id: aliceSecretId }]);

    const { data: bobData } = await ler(bob);
    expect(bobData ?? []).toHaveLength(0);
    // Sem filtro também: o Bob não pode ver segredo de workspace nenhum.
    const { data: bobTudo } = await bob.client.from('workspace_secrets').select('id').limit(1);
    expect(bobTudo ?? []).toHaveLength(0);
  });

  it('workspace_secrets — get_masked_secrets RPC works for owner only', async () => {
    const { data: aliceMasked, error: aliceErr } = await alice.client.rpc('get_masked_secrets', {
      p_workspace_id: aliceWorkspaceId,
    });
    expect(aliceErr).toBeNull();
    expect(aliceMasked).toHaveLength(1);
    expect(aliceMasked[0]).toMatchObject({ id: aliceSecretId, key_name: 'RLS_TEST' });
    expect(JSON.stringify(aliceMasked)).not.toContain('valor-de-teste');

    const { data: bobMasked } = await bob.client.rpc('get_masked_secrets', {
      p_workspace_id: aliceWorkspaceId,
    });
    expect(bobMasked ?? []).toHaveLength(0);
  });

  it('audit_log — INSERT direto é negado; log_audit_entry chega à trilha, sem deixar linha', async () => {
    const linha = { user_id: alice.id, action: 'rls.test.direct', entity_type: 'test' };
    // `audit_log` (legada) pode recusar no gatilho de partição, antes da RLS: basta recusar.
    const { error: legadaErr } = await alice.client.from('audit_log').insert(linha);
    expect(legadaErr).not.toBeNull();
    const { error: directErr } = await alice.client
      .from('audit_log_v2')
      .insert({ ...linha, resource_type: 'test' });
    expect(directErr?.code, directErr?.message).toBe(SEM_PERMISSAO);

    // `p_entity_type` nulo derruba o INSERT da função em `resource_type`: prova que a Alice tem
    // EXECUTE e que a função grava em `audit_log_v2`, e a transação é desfeita.
    const { error: rpcErr } = await alice.client.rpc('log_audit_entry', {
      p_action: 'rls.test.rpc',
      p_entity_type: null,
      p_entity_id: null,
      p_metadata: { source: 'rls-suite' },
    });
    expect(rpcErr?.code, rpcErr?.message).toBe(NOT_NULL);
    expect(rpcErr?.message).toMatch(/resource_type.*audit_log_v2/);
  });

  it('api_keys — Bob cannot read Alice key_hash', async () => {
    const service = getServiceClient();
    const { data: inserted } = await service
      .from('api_keys')
      .insert({
        user_id: alice.id,
        workspace_id: aliceWorkspaceId,
        name: 'rls-test-key',
        key_prefix: 'sk_test_',
        key_hash: 'fake-sha256-hash-for-rls-test',
      })
      .select('id')
      .single();
    expect(inserted?.id).toBeTruthy();

    const { data: bobView } = await bob.client.from('api_keys').select('*').eq('id', inserted!.id);
    expect(bobView ?? []).toHaveLength(0);

    // Cleanup
    await service.from('api_keys').delete().eq('id', inserted!.id);
  });

  it('workspace_members — non-members get nothing', async () => {
    const { data } = await bob.client
      .from('workspace_members')
      .select('*')
      .eq('workspace_id', aliceWorkspaceId);
    expect(data ?? []).toHaveLength(0);
  });
});
