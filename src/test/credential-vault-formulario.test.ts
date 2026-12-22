import { describe, it, expect } from 'vitest';
import {
  rascunhoVazio,
  dadosCredencial,
  validarRascunho,
  paraCriacao,
  camposDoTemplate,
  podeRotacionar,
  podeRevogar,
} from '@/lib/vault/formularioCredencial';
import { CREDENTIAL_TEMPLATES } from '@/services/presets/credentialPresets';

const tpl = CREDENTIAL_TEMPLATES.whatsapp_evolution;

describe('formulário do Credential Vault', () => {
  it('rascunho nasce com um campo por item do template, vazio', () => {
    const r = rascunhoVazio(tpl);
    expect(Object.keys(r.values).sort()).toEqual([...tpl.fields].sort());
    expect(r.credential_type).toBe('api_key');
    expect(r.service_name).toBe('whatsapp');
  });

  it('recusa gravar sem nome, sem serviço ou sem nenhum campo', () => {
    const r = { ...rascunhoVazio(tpl), name: ' ', service_name: '' };
    const erros = validarRascunho(r);
    expect(erros).toContain('Informe um nome para a credencial.');
    expect(erros).toContain('Informe o serviço (um dos templates acima).');
    expect(erros).toContain('Preencha ao menos um campo da credencial.');
  });

  it('aceita quando ao menos um segredo é preenchido e converte no payload', () => {
    const r = { ...rascunhoVazio(tpl), rotation_interval_days: '30' };
    r.values.api_key = '  abc  ';
    expect(validarRascunho(r)).toEqual([]);
    const p = paraCriacao(r);
    expect(p.data).toEqual({ api_key: 'abc' });
    expect(p.rotation_interval_days).toBe(30);
    expect(p.name).toBe(tpl.label);
  });

  it('rejeita rotação zero/negativa e data inválida', () => {
    const r = { ...rascunhoVazio(tpl), rotation_interval_days: '0', expires_at: '31/02/x' };
    r.values.api_key = 'x';
    const erros = validarRascunho(r);
    expect(erros.some((e) => e.includes('rotação'))).toBe(true);
    expect(erros.some((e) => e.includes('expiração'))).toBe(true);
  });

  it('data aceita vira ISO', () => {
    const r = { ...rascunhoVazio(tpl), expires_at: '2027-01-31' };
    r.values.api_key = 'x';
    expect(paraCriacao(r).expires_at).toBe(new Date('2027-01-31').toISOString());
  });

  it('marca como secreto só o que é segredo', () => {
    const campos = camposDoTemplate(tpl.fields);
    const porChave = Object.fromEntries(campos.map((c) => [c.chave, c.secreto]));
    expect(porChave.api_key).toBe(true);
    expect(porChave.instance_name).toBe(false);
    expect(porChave.server_url).toBe(false);
  });

  it('não deixa rotacionar revogada nem revogar de novo', () => {
    expect(podeRotacionar('active')).toBe(true);
    expect(podeRotacionar('expired')).toBe(true);
    expect(podeRotacionar('revoked')).toBe(false);
    expect(podeRevogar('active')).toBe(true);
    expect(podeRevogar('revoked')).toBe(false);
  });

  it('não perde campo já preenchido ao limpar espaços', () => {
    const r = rascunhoVazio(tpl);
    r.values.api_key = 'id';
    r.values.server_url = 'seg';
    expect(Object.keys(dadosCredencial(r))).toEqual(['api_key', 'server_url']);
  });
});
