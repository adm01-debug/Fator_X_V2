/**
 * Persistencia do SSO empresarial (EnterpriseSSOPage).
 *
 * Antes deste servico a tela guardava provedor, metadata, dominios e o switch "forcar SSO"
 * em useState: o botao Salvar so mostrava "persistencia de SSO ainda nao implementada" e
 * tudo sumia ao recarregar. As tabelas workspace_sso_config / workspace_sso_domains nascem
 * em 20261229090000_workspace_sso_persistente.sql.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { resolveWorkspaceIdAtual } from '@/hooks/useCurrentWorkspace';

export type SsoProvider = 'okta' | 'azure-ad' | 'google' | 'onelogin' | 'auth0' | 'custom';

export interface SsoConfig {
  provider: SsoProvider;
  metadata_url: string;
  entity_id: string;
  enforced: boolean;
  scim_enabled: boolean;
  updated_at: string | null;
}

export interface SsoDomain {
  id: string;
  domain: string;
  verified: boolean;
  verification_token: string;
}

const CONFIG_PADRAO: SsoConfig = {
  provider: 'okta',
  metadata_url: '',
  entity_id: '',
  enforced: false,
  scim_enabled: false,
  updated_at: null,
};

/** A tela lista os dominios do workspace; o teto evita pagina ilimitada (ETAPA 262). */
const TETO_DOMINIOS = 500;

async function exigirWorkspace(): Promise<string> {
  const workspaceId = await resolveWorkspaceIdAtual();
  if (!workspaceId) throw new Error('Workspace nao identificado');
  return workspaceId;
}

export async function getSsoConfig(): Promise<SsoConfig> {
  const workspaceId = await exigirWorkspace();
  const { data, error } = await supabaseExternal
    .from('workspace_sso_config')
    .select('provider, metadata_url, entity_id, enforced, scim_enabled, updated_at')
    .eq('workspace_id', workspaceId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return CONFIG_PADRAO;
  return {
    provider: (data.provider as SsoProvider) ?? 'okta',
    metadata_url: data.metadata_url ?? '',
    entity_id: data.entity_id ?? '',
    enforced: Boolean(data.enforced),
    scim_enabled: Boolean(data.scim_enabled),
    updated_at: data.updated_at ?? null,
  };
}

export async function salvarSsoConfig(config: Omit<SsoConfig, 'updated_at'>): Promise<void> {
  const workspaceId = await exigirWorkspace();
  const { data: usuario } = await supabaseExternal.auth.getUser();
  const { error } = await supabaseExternal.from('workspace_sso_config').upsert(
    {
      workspace_id: workspaceId,
      provider: config.provider,
      metadata_url: config.metadata_url || null,
      entity_id: config.entity_id || null,
      enforced: config.enforced,
      scim_enabled: config.scim_enabled,
      updated_by: usuario?.user?.id ?? null,
    },
    { onConflict: 'workspace_id' },
  );
  if (error) throw error;
}

export async function listSsoDomains(): Promise<SsoDomain[]> {
  const workspaceId = await exigirWorkspace();
  const { data, error } = await supabaseExternal
    .from('workspace_sso_domains')
    .select('id, domain, verified, verification_token')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: true })
    .range(0, TETO_DOMINIOS - 1);
  if (error) throw error;
  return (data ?? []) as SsoDomain[];
}

/** Normaliza para minusculo e sem espaco; o banco valida o formato e recusa duplicata. */
export async function adicionarSsoDominio(domain: string): Promise<SsoDomain> {
  const workspaceId = await exigirWorkspace();
  const limpo = domain.trim().toLowerCase();
  const { data: usuario } = await supabaseExternal.auth.getUser();
  const { data, error } = await supabaseExternal
    .from('workspace_sso_domains')
    .insert({
      workspace_id: workspaceId,
      domain: limpo,
      created_by: usuario?.user?.id ?? null,
    })
    .select('id, domain, verified, verification_token')
    .single();
  if (error) throw error;
  return comoDominio(data);
}

export async function removerSsoDominio(id: string): Promise<void> {
  const workspaceId = await exigirWorkspace();
  const { error } = await supabaseExternal
    .from('workspace_sso_domains')
    .delete()
    .eq('id', id)
    .eq('workspace_id', workspaceId);
  if (error) throw error;
}

function comoDominio(data: unknown): SsoDomain {
  return data as SsoDomain;
}