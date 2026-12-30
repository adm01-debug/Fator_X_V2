/**
 * Residencia de dados por workspace (DataResidencyPage).
 *
 * Antes a tela vivia em useState e listava tenants ficticios (ws_001 com 142 GB). Agora a
 * escolha persiste em workspace_data_residency e a lista de tenants vem de public.workspaces.
 *
 * O que este servico NAO faz: mover dado de regiao. `applied` existe justamente para a tela
 * nao afirmar que a movimentacao aconteceu quando so a intencao foi registrada.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { resolveWorkspaceIdAtual } from '@/hooks/useCurrentWorkspace';

/** A tela lista todos os workspaces da sessao; o teto evita pagina ilimitada (ETAPA 262). */
const TETO_TENANTS = 500;

export type DataRegion =
  | 'br-sa-east-1'
  | 'us-east-1'
  | 'eu-west-1'
  | 'eu-central-1'
  | 'ap-southeast-1';

export interface ResidenciaConfig {
  primary_region: DataRegion;
  encryption_at_rest: boolean;
  byok_enabled: boolean;
  export_blocked: boolean;
  applied: boolean;
  applied_at: string | null;
}

export interface TenantResidencia {
  id: string;
  name: string;
  region: DataRegion;
  applied: boolean;
}

const PADRAO: ResidenciaConfig = {
  primary_region: 'br-sa-east-1',
  encryption_at_rest: true,
  byok_enabled: false,
  export_blocked: true,
  applied: false,
  applied_at: null,
};

async function exigirWorkspace(): Promise<string> {
  const workspaceId = await resolveWorkspaceIdAtual();
  if (!workspaceId) throw new Error('Workspace não identificado');
  return workspaceId;
}

export async function getResidencia(): Promise<ResidenciaConfig> {
  const workspaceId = await exigirWorkspace();
  const { data, error } = await supabaseExternal
    .from('workspace_data_residency')
    .select('primary_region, encryption_at_rest, byok_enabled, export_blocked, applied, applied_at')
    .eq('workspace_id', workspaceId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return PADRAO;
  return {
    primary_region: (data.primary_region as DataRegion) ?? 'br-sa-east-1',
    encryption_at_rest: Boolean(data.encryption_at_rest),
    byok_enabled: Boolean(data.byok_enabled),
    export_blocked: Boolean(data.export_blocked),
    applied: Boolean(data.applied),
    applied_at: data.applied_at ?? null,
  };
}

export async function salvarResidencia(config: Omit<ResidenciaConfig, 'applied' | 'applied_at'>): Promise<void> {
  const workspaceId = await exigirWorkspace();
  const { data: usuario } = await supabaseExternal.auth.getUser();
  const { error } = await supabaseExternal.from('workspace_data_residency').upsert(
    {
      workspace_id: workspaceId,
      primary_region: config.primary_region,
      encryption_at_rest: config.encryption_at_rest,
      byok_enabled: config.byok_enabled,
      export_blocked: config.export_blocked,
      updated_by: usuario?.user?.id ?? null,
    },
    { onConflict: 'workspace_id' },
  );
  if (error) throw error;
}

/**
 * Tenants reais: toda linha de workspace_members visivel pela sessao. A regiao vem da
 * configuracao de residencia quando existe; sem configuracao, fica a padrao do sistema.
 */
export async function listarTenants(): Promise<TenantResidencia[]> {
  // workspace-members: uso legitimo — a tela lista todos os workspaces da sessao,
  // nao escolhe o "ativo"; por isso nao passa pelo resolvedor unico.
  const { data: vinculos, error: erroVinculo } = await supabaseExternal
    .from('workspace_members')
    .select('workspace_id')
    .range(0, TETO_TENANTS - 1);
  if (erroVinculo) throw erroVinculo;

  const ids = [...new Set((vinculos ?? []).map((v) => v.workspace_id).filter(Boolean))] as string[];
  if (ids.length === 0) return [];

  const [{ data: workspaces, error: erroWs }, { data: residencias, error: erroRes }] = await Promise.all([
    supabaseExternal.from('workspaces').select('id, name').in('id', ids).range(0, TETO_TENANTS - 1),
    supabaseExternal
      .from('workspace_data_residency')
      .select('workspace_id, primary_region, applied')
      .in('workspace_id', ids)
      .range(0, TETO_TENANTS - 1),
  ]);
  if (erroWs) throw erroWs;
  if (erroRes) throw erroRes;

  const porWorkspace = new Map((residencias ?? []).map((r) => [r.workspace_id, r]));
  return (workspaces ?? []).map((w) => {
    const r = porWorkspace.get(w.id);
    return {
      id: w.id,
      name: w.name,
      region: (r?.primary_region as DataRegion) ?? 'br-sa-east-1',
      applied: Boolean(r?.applied),
    };
  });
}