/**
 * Nexus Agents Studio — LGPD Compliance Service
 * All read/write operations MUST go through lgpd-manager Edge Function
 * to ensure consistent RLS enforcement across workspaces.
 */
import JSZip from 'jszip';
import { supabaseExternal } from '@/integrations/supabase/externalClient';

export interface ConsentRecord {
  id: string;
  purpose?: string;
  consent_type: string;
  granted: boolean;
  created_at: string;
}

export interface DeletionRequest {
  id: string;
  reason: string | null;
  scope?: string | null;
  status: string;
  requested_at: string;
}

export async function listConsentRecords(): Promise<ConsentRecord[]> {
  const { data, error } = await supabaseExternal.functions.invoke('lgpd-manager', {
    body: { action: 'list_consents' },
  });
  if (error) throw new Error(`Failed to list consent records: ${error.message}`);
  return ((data as { consents?: ConsentRecord[] })?.consents ?? []) as ConsentRecord[];
}

export async function listDeletionRequests(): Promise<DeletionRequest[]> {
  const { data, error } = await supabaseExternal.functions.invoke('lgpd-manager', {
    body: { action: 'list_deletion_requests' },
  });
  if (error) throw new Error(`Failed to list deletion requests: ${error.message}`);
  return ((data as { requests?: DeletionRequest[] })?.requests ?? []) as DeletionRequest[];
}

export interface ExportPayload {
  action: string;
  user_id: string;
  scope?: string;
  data: Record<string, unknown[]>;
  counts: Record<string, number>;
  scope_counts?: Record<string, number>;
  truncated?: string[];
  not_covered?: string[];
}

export interface DeletionResult {
  items_deleted: number;
  deleted: Record<string, number>;
  request_id: string | null;
}

export interface AnonymizeResult {
  status: string;
  ref: string;
  anonymized: Record<string, number>;
}

/**
 * Empacota o retorno de `exportSubject` num ZIP com um JSON por fonte e um
 * manifesto. O manifesto fica dentro do pacote porque e nele que vao os avisos de
 * corte, de fonte nao coberta e de escopo: quem recebe o arquivo le os avisos sem
 * depender do corpo da resposta ter sobrevivido.
 */
export async function buildExportZip(payload: ExportPayload): Promise<Blob> {
  const zip = new JSZip();
  const data = payload.data ?? {};
  for (const [source, rows] of Object.entries(data)) {
    zip.file(`${source}.json`, JSON.stringify(rows ?? [], null, 2));
  }
  zip.file(
    'manifesto.json',
    JSON.stringify(
      {
        action: payload.action,
        user_id: payload.user_id,
        scope: payload.scope ?? null,
        gerado_em: new Date().toISOString(),
        contagens: { ...payload.counts, ...(payload.scope_counts ?? {}) },
        truncado: payload.truncated ?? [],
        nao_coberto: payload.not_covered ?? [],
      },
      null,
      2,
    ),
  );
  return zip.generateAsync({ type: 'blob' });
}

export async function exportMyData(): Promise<ExportPayload> {
  const { data, error } = await supabaseExternal.functions.invoke('lgpd-manager', {
    body: { action: 'export_data' },
  });
  if (error) throw error;
  const payload = data as ExportPayload;
  return { ...payload, counts: payload?.counts ?? {} };
}

export async function requestDeletion(
  scope: string,
  reason?: string,
): Promise<DeletionResult> {
  const { data, error } = await supabaseExternal.functions.invoke('lgpd-manager', {
    body: { action: 'request_deletion', scope, reason },
  });
  if (error) throw error;
  const result = data as DeletionResult;
  return {
    request_id: result?.request_id ?? null,
    deleted: result?.deleted ?? {},
    items_deleted: result?.items_deleted ?? 0,
  };
}

export async function deleteMyData(
  scope: string,
  reason?: string,
): Promise<DeletionResult> {
  const { data, error } = await supabaseExternal.functions.invoke('lgpd-manager', {
    body: { action: 'delete_data', scope, reason },
  });
  if (error) throw error;
  const result = data as DeletionResult;
  return {
    request_id: result?.request_id ?? null,
    deleted: result?.deleted ?? {},
    items_deleted: result?.items_deleted ?? 0,
  };
}

export async function anonymizeMyData(reason?: string): Promise<AnonymizeResult> {
  const { data, error } = await supabaseExternal.functions.invoke('lgpd-manager', {
    body: { action: 'anonymize', scope: 'all', reason },
  });
  if (error) throw error;
  return data as AnonymizeResult;
}

export async function manageConsent(purpose: string, grant: boolean) {
  const { error } = await supabaseExternal.functions.invoke('lgpd-manager', {
    body: { action: grant ? 'consent_grant' : 'consent_revoke', purpose, legal_basis: 'consent' },
  });
  if (error) throw new Error(`Failed to ${grant ? 'grant' : 'revoke'} consent: ${error.message}`);
}
