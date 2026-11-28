import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.fn();
const warn = vi.fn();

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { rpc: (...a: unknown[]) => rpc(...a) },
}));
vi.mock('@/lib/logger', () => ({
  logger: { warn: (...a: unknown[]) => warn(...a) },
}));

const { audit, logAudit } = await import('@/lib/auditService');

beforeEach(() => {
  rpc.mockReset();
  warn.mockReset();
  rpc.mockResolvedValue({ error: null });
});

describe('logAudit', () => {
  it('envia action, entity_type, entity_id e metadata para log_audit_entry', async () => {
    await logAudit({
      action: 'agent.create',
      entity_type: 'agent',
      entity_id: 'a1',
      metadata: { name: 'Bot' },
    });

    expect(rpc).toHaveBeenCalledWith('log_audit_entry', {
      p_action: 'agent.create',
      p_entity_type: 'agent',
      p_entity_id: 'a1',
      p_metadata: { name: 'Bot' },
    });
  });

  it('normaliza entity_id e metadata ausentes para null e objeto vazio', async () => {
    await logAudit({ action: 'auth.login', entity_type: 'auth' });

    expect(rpc).toHaveBeenCalledWith('log_audit_entry', {
      p_action: 'auth.login',
      p_entity_type: 'auth',
      p_entity_id: null,
      p_metadata: {},
    });
  });

  it('nao lanca quando o rpc retorna erro — auditar nunca quebra o fluxo do chamador', async () => {
    rpc.mockResolvedValue({ error: { message: 'permission denied' } });

    await expect(
      logAudit({ action: 'agent.update', entity_type: 'agent', entity_id: 'a1' }),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith('Failed to write audit log', {
      error: 'permission denied',
      action: 'agent.update',
    });
  });

  it('nao lanca quando o rpc rejeita a promise', async () => {
    rpc.mockRejectedValue(new Error('network down'));

    await expect(
      logAudit({ action: 'kb.delete', entity_type: 'knowledge_base', entity_id: 'k1' }),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith('Audit logging failed silently', {
      error: 'Error: network down',
    });
  });
});

describe('audit wrappers', () => {
  it('agentDuplicated grava o par id original -> novo id', async () => {
    await audit.agentDuplicated('orig', 'novo');

    expect(rpc).toHaveBeenCalledWith(
      'log_audit_entry',
      expect.objectContaining({
        p_action: 'agent.duplicate',
        p_entity_type: 'agent',
        p_entity_id: 'orig',
        p_metadata: { newId: 'novo' },
      }),
    );
  });

  it('secretCreated nao expoe valor do segredo, apenas o nome da chave', async () => {
    await audit.secretCreated('STRIPE_KEY');

    expect(rpc).toHaveBeenCalledWith(
      'log_audit_entry',
      expect.objectContaining({
        p_action: 'secret.create',
        p_entity_type: 'workspace_secret',
        p_metadata: { keyName: 'STRIPE_KEY' },
      }),
    );
  });

  it('skillThresholdCalibrated preenche os defaults de escala e instabilidade', async () => {
    await audit.skillThresholdCalibrated({ from: 0.2, to: 0.18, sampleSize: 40, accuracy: 0.9 });

    expect(rpc).toHaveBeenCalledWith(
      'log_audit_entry',
      expect.objectContaining({
        p_action: 'skill.threshold_calibrate',
        p_entity_type: 'skill_classifier',
        p_metadata: expect.objectContaining({
          from: 0.2,
          to: 0.18,
          sample_size: 40,
          accuracy: 0.9,
          scale: 'dominio',
          overridden_instability: false,
          instability_reason: 'estavel',
          events_in_window: 0,
          reversals: 0,
        }),
      }),
    );
  });

  it('skillThresholdCalibrated omite override_reason quando nao ha justificativa', async () => {
    await audit.skillThresholdCalibrated({ from: null, to: 0.3, sampleSize: 10, accuracy: null });

    const meta = rpc.mock.calls[0][1].p_metadata as Record<string, unknown>;
    expect(meta).not.toHaveProperty('override_reason');
  });

  it('skillThresholdCalibrated registra override_reason quando o curador passa a justificativa', async () => {
    await audit.skillThresholdCalibrated({
      from: 0.2,
      to: 0.15,
      sampleSize: 12,
      accuracy: 0.7,
      scale: 'plataforma',
      overriddenInstability: true,
      instabilityReason: 'oscilacao',
      eventsInWindow: 9,
      reversals: 3,
      overrideReason: 'amostra pequena mas estavel ha 3 semanas',
    });

    expect(rpc).toHaveBeenCalledWith(
      'log_audit_entry',
      expect.objectContaining({
        p_metadata: expect.objectContaining({
          scale: 'plataforma',
          overridden_instability: true,
          instability_reason: 'oscilacao',
          events_in_window: 9,
          reversals: 3,
          override_reason: 'amostra pequena mas estavel ha 3 semanas',
        }),
      }),
    );
  });
});
