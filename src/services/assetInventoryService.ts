import { supabaseExternal } from "@/integrations/supabase/externalClient";
import type { Database } from "@/integrations/supabase/types";

/**
 * Página padrão das listagens de GRC/resiliência. São tabelas de registro
 * operacional (dezenas a centenas de linhas) abertas numa tabela de tela; o teto
 * existe para nenhuma delas varrer a tabela quando o registro crescer.
 */
const GRC_PAGE_SIZE = 50;

export type AssetType = Database["public"]["Enums"]["asset_type"];
export type AssetEnvironment = Database["public"]["Enums"]["asset_environment"];
export type AssetClassification = Database["public"]["Enums"]["asset_classification"];
export type AssetStatus = Database["public"]["Enums"]["asset_status"];

export type Asset = Database["public"]["Tables"]["assets"]["Row"];
export type AssetAudit = Database["public"]["Tables"]["asset_audits"]["Row"];

export interface AssetSummary {
  total: number;
  no_owner: number;
  audit_overdue: number;
  warranty_expiring: number;
}

export async function listAssets(workspaceId: string): Promise<Asset[]> {
  const { data, error } = await supabaseExternal
    .from("assets")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false }).limit(GRC_PAGE_SIZE);
  if (error) throw error;
  return data ?? [];
}

export async function getAssetSummary(workspaceId: string): Promise<AssetSummary> {
  const { data, error } = await supabaseExternal.rpc("get_asset_summary", { p_workspace_id: workspaceId });
  if (error) throw error;
  // A RPC devolve uma lista de uma linha, com nomes próprios.
  const row = data?.[0];
  return {
    total: Number(row?.total_assets ?? 0),
    no_owner: Number(row?.no_owner ?? 0),
    audit_overdue: Number(row?.no_audit_90d ?? 0),
    warranty_expiring: Number(row?.warranty_expiring_30d ?? 0),
  };
}

export interface RegisterAssetInput {
  workspace_id: string;
  name: string;
  asset_type: AssetType;
  classification?: AssetClassification;
  environment?: AssetEnvironment;
  category?: string | null;
  owner_id?: string | null;
  vendor?: string | null;
  model?: string | null;
  serial_number?: string | null;
  hostname?: string | null;
  ip_address?: string | null;
  os?: string | null;
  version?: string | null;
  location?: string | null;
  purchased_at?: string | null;
  warranty_until?: string | null;
  tags?: string[];
}

export async function registerAsset(input: RegisterAssetInput): Promise<string> {
  const { data, error } = await supabaseExternal.rpc("register_asset", {
    p_workspace_id: input.workspace_id,
    p_name: input.name,
    p_asset_type: input.asset_type,
    p_classification: input.classification ?? "internal",
    p_environment: input.environment ?? "production",
    p_category: input.category ?? undefined,
    p_owner_id: input.owner_id ?? undefined,
    p_vendor: input.vendor ?? undefined,
    p_model: input.model ?? undefined,
    p_serial_number: input.serial_number ?? undefined,
    p_hostname: input.hostname ?? undefined,
    p_ip_address: input.ip_address ?? undefined,
    p_os: input.os ?? undefined,
    p_version: input.version ?? undefined,
    p_location: input.location ?? undefined,
    p_purchased_at: input.purchased_at ?? undefined,
    p_warranty_until: input.warranty_until ?? undefined,
    p_tags: input.tags ?? [],
  });
  if (error) throw error;
  return data as string;
}

export async function auditAsset(
  assetId: string,
  findings: string,
  statusAfter: AssetStatus = "active",
  notes?: string,
): Promise<string> {
  const { data, error } = await supabaseExternal.rpc("audit_asset", {
    p_asset_id: assetId,
    p_findings: findings,
    p_status_after: statusAfter,
    p_notes: notes ?? undefined,
  });
  if (error) throw error;
  return data as string;
}

export async function decommissionAsset(assetId: string, reason: string): Promise<void> {
  const { error } = await supabaseExternal.rpc("decommission_asset", {
    p_asset_id: assetId,
    p_reason: reason,
  });
  if (error) throw error;
}

export async function listAssetAudits(assetId: string): Promise<AssetAudit[]> {
  const { data, error } = await supabaseExternal
    .from("asset_audits")
    .select("*")
    .eq("asset_id", assetId)
    .order("audited_at", { ascending: false }).limit(GRC_PAGE_SIZE);
  if (error) throw error;
  return data ?? [];
}

// Helpers
export function isWarrantyExpiring(asset: Asset, daysAhead = 30): boolean {
  if (!asset.warranty_until) return false;
  const today = new Date();
  const warranty = new Date(asset.warranty_until);
  const diff = (warranty.getTime() - today.getTime()) / (1000 * 60 * 60 * 24);
  return diff >= 0 && diff <= daysAhead;
}

export function isAuditOverdue(asset: Asset, days = 90): boolean {
  if (asset.status === "decommissioned") return false;
  if (!asset.last_seen_at) return true;
  const last = new Date(asset.last_seen_at);
  const diff = (Date.now() - last.getTime()) / (1000 * 60 * 60 * 24);
  return diff > days;
}
