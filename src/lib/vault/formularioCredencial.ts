/**
 * Regras do formulário do Credential Vault.
 *
 * Antes o painel só listava: "Use os templates acima para adicionar" não levava
 * a lugar nenhum e não havia como criar, rotacionar ou revogar. Estas funções
 * são puras para poderem ser testadas sem tela.
 */
import type { CredentialType } from '@/services/types/credentialVaultTypes';

export interface CampoFormulario {
  chave: string;
  rotulo: string;
  secreto: boolean;
}

export interface RascunhoCredencial {
  name: string;
  service_name: string;
  credential_type: CredentialType;
  description: string;
  rotation_interval_days: string;
  expires_at: string;
  values: Record<string, string>;
}

export function rascunhoVazio(template: {
  type: CredentialType;
  fields: string[];
  service: string;
  label: string;
}): RascunhoCredencial {
  const values: Record<string, string> = {};
  for (const f of template.fields) values[f] = '';
  return {
    name: template.label,
    service_name: template.service,
    credential_type: template.type,
    description: '',
    rotation_interval_days: '',
    expires_at: '',
    values,
  };
}

/** O que o serviço espera em `data`: só os campos preenchidos. */
export function dadosCredencial(r: RascunhoCredencial): Record<string, string> {
  const saida: Record<string, string> = {};
  for (const [k, v] of Object.entries(r.values)) {
    const limpo = v.trim();
    if (limpo) saida[k] = limpo;
  }
  return saida;
}

/** Devolve a lista de erros em português; vazia quando está tudo certo. */
export function validarRascunho(r: RascunhoCredencial): string[] {
  const erros: string[] = [];
  if (!r.name.trim()) erros.push('Informe um nome para a credencial.');
  if (!r.service_name.trim()) erros.push('Informe o serviço (um dos templates acima).');
  if (Object.keys(dadosCredencial(r)).length === 0) {
    erros.push('Preencha ao menos um campo da credencial.');
  }
  if (r.rotation_interval_days.trim()) {
    const dias = Number(r.rotation_interval_days);
    if (!Number.isFinite(dias) || dias <= 0) {
      erros.push('A rotação deve ser um número de dias maior que zero.');
    }
  }
  if (r.expires_at && Number.isNaN(Date.parse(r.expires_at))) {
    erros.push('A data de expiração é inválida.');
  }
  return erros;
}

/** Converte o rascunho no payload de criação do serviço. */
export function paraCriacao(r: RascunhoCredencial) {
  const dias = r.rotation_interval_days.trim() ? Number(r.rotation_interval_days) : undefined;
  return {
    name: r.name.trim(),
    description: r.description.trim(),
    credential_type: r.credential_type,
    service_name: r.service_name.trim(),
    data: dadosCredencial(r),
    expires_at: r.expires_at ? new Date(r.expires_at).toISOString() : undefined,
    rotation_interval_days: dias,
  };
}

/** Campos do formulário conforme o template, com os secretos marcados. */
export function camposDoTemplate(fields: string[]): CampoFormulario[] {
  return fields.map((chave) => ({
    chave,
    rotulo: chave.replace(/_/g, ' '),
    secreto: /key|secret|token|password|senha/i.test(chave),
  }));
}

/** Status que ainda permitem rotação. */
export function podeRotacionar(status: string): boolean {
  return status === 'active' || status === 'rotating' || status === 'expired';
}

/** Status em que revogar mudaria alguma coisa. */
export function podeRevogar(status: string): boolean {
  return status !== 'revoked';
}
