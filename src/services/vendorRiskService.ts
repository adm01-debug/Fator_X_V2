import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { rpcCall } from '@/lib/supabaseExtended';
import { carimboDoInquilino } from '@/lib/inquilino';

/**
 * Página padrão das listagens de GRC/resiliência. São tabelas de registro
 * operacional (dezenas a centenas de linhas) abertas numa tabela de tela; o teto
 * existe para nenhuma delas varrer a tabela quando o registro crescer.
 */
const GRC_PAGE_SIZE = 50;

export type VendorType = 'saas' | 'processor' | 'api' | 'infra' | 'consulting' | 'other';
export type Criticality = 'critical' | 'high' | 'medium' | 'low';
export type DataClassification = 'pii' | 'phi' | 'financial' | 'confidential' | 'public';
export type VendorStatus = 'active' | 'under_review' | 'suspended' | 'offboarded';
export type DocType =
  'dpa' | 'soc2' | 'iso27001' | 'pentest_report' | 'questionnaire' | 'contract' | 'other';

export interface Vendor {
  id: string;
  workspace_id: string;
  name: string;
  vendor_type: VendorType;
  website: string | null;
  contact_email: string | null;
  criticality: Criticality;
  data_classification: DataClassification;
  status: VendorStatus;
  onboarded_at: string;
  offboarded_at: string | null;
  dpa_signed: boolean;
  dpa_expires_at: string | null;
  soc2_valid_until: string | null;
  iso27001_valid_until: string | null;
  next_review_due: string | null;
  notes: string | null;
  owner_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface VendorAssessment {
  id: string;
  vendor_id: string;
  assessed_by: string;
  assessed_at: string;
  security_score: number;
  compliance_score: number;
  operational_score: number;
  risk_score: number;
  findings: string[];
  recommendations: string | null;
  next_review_due: string | null;
  created_at: string;
}

export interface VendorDocument {
  id: string;
  vendor_id: string;
  doc_type: DocType;
  title: string;
  file_url: string | null;
  valid_until: string | null;
  uploaded_by: string;
  uploaded_at: string;
  notes: string | null;
}

export interface VendorSummary {
  total: number;
  active: number;
  critical: number;
  dpa_expiring: number;
  dpa_expired: number;
  certs_expired: number;
  overdue_reviews: number;
  by_type: Record<string, number>;
  by_criticality: Record<string, number>;
}

/** `criticality` é texto no banco: ordenar lá devolve critical, high, low, medium. */
const CRITICALITY_ORDER: Record<Criticality, number> = { critical: 0, high: 1, medium: 2, low: 3 };

/**
 * Cadastro completo, em páginas de `GRC_PAGE_SIZE`. A tela filtra e conta esta lista em memória:
 * com teto fixo, fornecedor além da primeira página não aparecia em filtro nenhum.
 */
export async function listVendors(workspaceId: string): Promise<Vendor[]> {
  const out: Vendor[] = [];
  for (let from = 0; ; from += GRC_PAGE_SIZE) {
    const { data, error } = await supabaseExternal
      .from('vendors')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + GRC_PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data || []) as Vendor[];
    out.push(...page);
    if (page.length < GRC_PAGE_SIZE) break;
  }
  return out.sort((a, b) => CRITICALITY_ORDER[a.criticality] - CRITICALITY_ORDER[b.criticality]);
}

export async function getVendor(id: string): Promise<Vendor | null> {
  const { data, error } = await supabaseExternal
    .from('vendors')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data as Vendor | null;
}

export async function listAssessments(vendorId: string): Promise<VendorAssessment[]> {
  const { data, error } = await supabaseExternal
    .from('vendor_assessments')
    .select('*')
    .eq('vendor_id', vendorId)
    .order('assessed_at', { ascending: false }).limit(GRC_PAGE_SIZE);
  if (error) throw error;
  return (data || []) as VendorAssessment[];
}

export async function listDocuments(vendorId: string): Promise<VendorDocument[]> {
  const { data, error } = await supabaseExternal
    .from('vendor_documents')
    .select('*')
    .eq('vendor_id', vendorId)
    .order('uploaded_at', { ascending: false }).limit(GRC_PAGE_SIZE);
  if (error) throw error;
  return (data || []) as VendorDocument[];
}

export interface RegisterVendorInput {
  workspaceId: string;
  name: string;
  vendorType: VendorType;
  criticality: Criticality;
  dataClassification: DataClassification;
  website?: string;
  contactEmail?: string;
  dpaSigned?: boolean;
  dpaExpiresAt?: string | null;
  soc2ValidUntil?: string | null;
  iso27001ValidUntil?: string | null;
  ownerId?: string | null;
  notes?: string;
}

export async function registerVendor(i: RegisterVendorInput): Promise<string> {
  const { data, error } = await supabaseExternal.rpc('register_vendor', {
    p_workspace_id: i.workspaceId,
    p_name: i.name,
    p_vendor_type: i.vendorType,
    p_criticality: i.criticality,
    p_data_classification: i.dataClassification,
    p_website: i.website ?? undefined,
    p_contact_email: i.contactEmail ?? undefined,
    p_dpa_signed: i.dpaSigned ?? false,
    p_dpa_expires_at: i.dpaExpiresAt ?? undefined,
    p_soc2_valid_until: i.soc2ValidUntil ?? undefined,
    p_iso27001_valid_until: i.iso27001ValidUntil ?? undefined,
    p_owner_id: i.ownerId ?? undefined,
    p_notes: i.notes ?? undefined,
  });
  if (error) throw error;
  return data as string;
}

export async function assessVendor(input: {
  vendorId: string;
  securityScore: number;
  complianceScore: number;
  operationalScore: number;
  findings?: string[];
  recommendations?: string;
}): Promise<string> {
  const { data, error } = await supabaseExternal.rpc('assess_vendor', {
    p_vendor_id: input.vendorId,
    p_security_score: input.securityScore,
    p_compliance_score: input.complianceScore,
    p_operational_score: input.operationalScore,
    p_findings: input.findings ?? [],
    p_recommendations: input.recommendations ?? undefined,
  });
  if (error) throw error;
  return data as string;
}

export async function offboardVendor(vendorId: string, notes?: string): Promise<void> {
  const { error } = await supabaseExternal.rpc('offboard_vendor', {
    p_vendor_id: vendorId,
    p_notes: notes ?? undefined,
  });
  if (error) throw error;
}

export async function suspendVendor(vendorId: string, reason?: string): Promise<void> {
  const { error } = await rpcCall('suspend_vendor', {
    p_vendor_id: vendorId,
    p_reason: reason ?? undefined,
  });
  if (error) throw error;
}

export async function reactivateVendor(vendorId: string, notes?: string): Promise<void> {
  const { error } = await rpcCall('reactivate_vendor', {
    p_vendor_id: vendorId,
    p_notes: notes ?? undefined,
  });
  if (error) throw error;
}

export async function uploadVendorDocument(input: {
  vendorId: string;
  docType: DocType;
  title: string;
  fileUrl?: string;
  validUntil?: string | null;
  notes?: string;
}): Promise<VendorDocument> {
  const vendor = await getVendor(input.vendorId);
  if (!vendor) throw new Error('Fornecedor não encontrado.');
  const carimbo = await carimboDoInquilino(vendor.workspace_id);

  const { data, error } = await supabaseExternal
    .from('vendor_documents')
    .insert({
      ...carimbo,
      vendor_id: input.vendorId,
      doc_type: input.docType,
      title: input.title,
      file_url: input.fileUrl ?? null,
      valid_until: input.validUntil ?? null,
      notes: input.notes ?? null,
      uploaded_by: carimbo.user_id,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as VendorDocument;
}

function contarPor(valores: readonly string[]): Record<string, number> {
  const contagem: Record<string, number> = {};
  for (const valor of valores) contagem[valor] = (contagem[valor] ?? 0) + 1;
  return contagem;
}

/**
 * Indicadores da tela, contados sobre o cadastro com os critérios originais do resumo
 * (migration 20260418140149).
 *
 * Não usa a RPC `get_vendor_summary`: a versão que está no banco conta revisão atrasada por
 * `next_review_at` (o cadastro grava `next_review_due`), soma DPA vencido em "vencendo" e não
 * devolve DPA nem certificado expirado.
 */
export async function getVendorSummary(workspaceId: string): Promise<VendorSummary> {
  const vendors = await listVendors(workspaceId);
  const ativos = vendors.filter((v) => v.status === 'active');
  const emVigor = vendors.filter((v) => v.status !== 'offboarded');
  return {
    total: vendors.length,
    active: ativos.length,
    critical: ativos.filter((v) => v.criticality === 'critical').length,
    dpa_expiring: emVigor.filter((v) => isDpaExpiringSoon(v)).length,
    dpa_expired: emVigor.filter(isDpaExpired).length,
    certs_expired: emVigor.filter(
      (v) => isCertExpired(v.soc2_valid_until) || isCertExpired(v.iso27001_valid_until),
    ).length,
    overdue_reviews: vendors.filter(isReviewOverdue).length,
    by_type: contarPor(emVigor.map((v) => v.vendor_type)),
    by_criticality: contarPor(emVigor.map((v) => v.criticality)),
  };
}

// ============ Helpers ============

export function isDpaExpired(v: Vendor): boolean {
  return !!v.dpa_signed && !!v.dpa_expires_at && new Date(v.dpa_expires_at) < new Date();
}

export function isDpaExpiringSoon(v: Vendor, days = 30): boolean {
  if (!v.dpa_signed || !v.dpa_expires_at) return false;
  const exp = new Date(v.dpa_expires_at).getTime();
  const now = Date.now();
  return exp >= now && exp <= now + days * 86_400_000;
}

export function isCertExpired(date: string | null | undefined): boolean {
  return !!date && new Date(date) < new Date();
}

export function isReviewOverdue(v: Vendor): boolean {
  return (
    v.status !== 'offboarded' && !!v.next_review_due && new Date(v.next_review_due) < new Date()
  );
}

export function criticalityColor(c: Criticality): string {
  switch (c) {
    case 'critical':
      return 'bg-destructive/15 text-destructive border-destructive/30';
    case 'high':
      return 'bg-nexus-amber/15 text-nexus-amber border-nexus-amber/30';
    case 'medium':
      return 'bg-primary/12 text-primary border-primary/30';
    default:
      return 'bg-secondary text-muted-foreground border-border/40';
  }
}

export function statusColor(s: VendorStatus): string {
  switch (s) {
    case 'active':
      return 'bg-nexus-emerald/15 text-nexus-emerald border-nexus-emerald/30';
    case 'under_review':
      return 'bg-primary/12 text-primary border-primary/30';
    case 'suspended':
      return 'bg-nexus-amber/15 text-nexus-amber border-nexus-amber/30';
    case 'offboarded':
      return 'bg-secondary text-muted-foreground border-border/40';
  }
}
