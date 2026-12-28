/**
 * Etapa 038 do docs/qa/04-PLANO.md: o cron-executor disparava para um destino que
 * vem de `cron_schedules.target_id` (texto livre) levando a service_role no header.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  isKnownEdgeFunction,
  isPrivateHost,
  webhookTargetError,
} from '../../supabase/functions/_shared/scheduleTarget.ts';

const CONHECIDAS = new Set(['llm-gateway', 'slack-alert-dispatcher']);
const SUPABASE = 'https://qdlnzopxrlsoljcrcmzv.supabase.co';

describe('edge_function — target_id precisa ser nome de function conhecida', () => {
  it('aceita nome que o manifesto conhece', () => {
    expect(isKnownEdgeFunction('llm-gateway', CONHECIDAS)).toBe(true);
  });

  it('recusa travessia de caminho que desviaria a service_role para o REST', () => {
    expect(isKnownEdgeFunction('../../rest/v1/workspaces?select=*', CONHECIDAS)).toBe(false);
    expect(isKnownEdgeFunction('..%2F..%2Frest', CONHECIDAS)).toBe(false);
  });

  it('recusa nome que nao existe no manifesto', () => {
    expect(isKnownEdgeFunction('function-que-nao-existe', CONHECIDAS)).toBe(false);
    expect(isKnownEdgeFunction('LLM-Gateway', CONHECIDAS)).toBe(false);
    expect(isKnownEdgeFunction('', CONHECIDAS)).toBe(false);
  });
});

describe('webhook — URL publica em https, sem credencial', () => {
  it('aceita webhook https publico', () => {
    expect(webhookTargetError('https://hooks.cliente.com/cron', SUPABASE)).toBeNull();
  });

  it('recusa http, loopback e faixas privadas', () => {
    for (const url of [
      'http://hooks.cliente.com/cron',
      'https://localhost/cron',
      'https://127.0.0.1/cron',
      'https://10.1.2.3/cron',
      'https://172.20.0.1/cron',
      'https://192.168.0.10/cron',
      'https://169.254.169.254/latest/meta-data',
      'https://[::1]/cron',
    ]) {
      expect(webhookTargetError(url, SUPABASE), url).not.toBeNull();
    }
  });

  it('recusa o proprio host do Supabase e URL com credencial', () => {
    expect(webhookTargetError(`${SUPABASE}/functions/v1/x`, SUPABASE)).not.toBeNull();
    expect(
      webhookTargetError('https://user:senha@hooks.cliente.com/cron', SUPABASE),
    ).not.toBeNull();
    expect(webhookTargetError('nao-e-url', SUPABASE)).not.toBeNull();
  });

  it('nao confunde 172.15/172.32 nem 11.x com faixa privada', () => {
    expect(isPrivateHost('172.15.0.1')).toBe(false);
    expect(isPrivateHost('172.32.0.1')).toBe(false);
    expect(isPrivateHost('11.0.0.1')).toBe(false);
  });
});

describe('cron-executor usa o guard nos dois ramos', () => {
  it('valida o nome antes de montar a URL da function', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'supabase/functions/cron-executor/index.ts'),
      'utf8',
    );
    const ramo = src.slice(src.indexOf("case 'edge_function'"), src.indexOf("case 'webhook'"));
    expect(ramo).toMatch(/isKnownEdgeFunction\(schedule\.target_id, knownFunctions\)/);
    expect(ramo.indexOf('isKnownEdgeFunction')).toBeLessThan(ramo.indexOf('fetchWithTimeout'));
    expect(ramo).toMatch(/execError = 'target_id invalido'/);
  });

  it('valida a URL antes de disparar o webhook', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'supabase/functions/cron-executor/index.ts'),
      'utf8',
    );
    const ramo = src.slice(src.indexOf("case 'webhook'"), src.indexOf("case 'workflow'"));
    expect(ramo).toMatch(/webhookTargetError\(schedule\.target_id, supabaseUrl\)/);
    expect(ramo.indexOf('webhookTargetError')).toBeLessThan(ramo.indexOf('fetchWithTimeout'));
  });
});
