import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  authenticateRequest,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  parseBody,
  z,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { anonymizeSubject, deleteSubject, exportSubject, type Db } from './titular.ts';

const LGPDInput = z.object({
  action: z.enum([
    'export_data',
    'delete_data',
    'request_deletion',
    'list_consents',
    'list_deletion_requests',
    'consent_grant',
    'consent_revoke',
    'revoke_consent',
    'anonymize',
  ]),
  target_user_id: z.string().uuid().optional(),
  scope: z.enum(['all', 'memories', 'sessions', 'traces', 'evaluations']).default('all'),
  consent_id: z.string().uuid().optional(),
  reason: z.string().max(500).optional(),
  purpose: z.string().optional(),
  legal_basis: z.string().optional(),
});

serve(
  handlerComTelemetria('lgpd-manager', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    try {
      const auth = await authenticateRequest(req, { requireWorkspace: true });
      if (auth.error) return auth.error;
      const { user, supabaseAdmin, workspaceId } = auth;

      const identifier = getRateLimitIdentifier(req, user.id);
      const rateCheck = await checkRateLimit(identifier, RATE_LIMITS.heavy);
      if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

      const parsed = await parseBody(req, LGPDInput);
      if (parsed.error) return parsed.error;
      const { action, target_user_id, scope, consent_id, reason, purpose, legal_basis } =
        parsed.data;

      const targetId = target_user_id || user.id;

      // Qualquer acao que leia ou altere dados de outro titular exige papel de
      // gestao no workspace. Antes, so o `delete_data` verificava: export_data
      // devolvia memorias, sessoes, traces e avaliacoes de qualquer pessoa, e
      // anonymize apagava o nome de qualquer conta. O front nunca envia
      // target_user_id para as acoes legitimas do proprio titular, entao a
      // checagem so dispara no uso indevido.
      if (targetId !== user.id) {
        const { data: membership } = await supabaseAdmin
          .from('workspace_members')
          .select('role')
          .eq('workspace_id', workspaceId)
          .eq('user_id', user.id)
          .maybeSingle();
        const role = String((membership as { role?: string } | null)?.role ?? '').toLowerCase();
        if (!['owner', 'admin', 'administrator'].includes(role)) {
          return errorResponse(
            req,
            'Apenas owner ou admin do workspace pode agir sobre os dados de outro titular.',
            403,
          );
        }

        // As ações abaixo filtram só por `user_id`, então alcançam os dados do titular em
        // qualquer workspace. E a RLS deixa o admin incluir qualquer user_id no próprio
        // workspace: ser membro daqui não basta, ele não pode ter outro.
        const { data: targetMemberships, error: targetError } = await supabaseAdmin
          .from('workspace_members')
          .select('workspace_id')
          .eq('user_id', targetId);
        if (targetError) throw targetError;
        const { data: ownedElsewhere, error: ownedError } = await supabaseAdmin
          .from('workspaces')
          .select('id')
          .eq('owner_id', targetId)
          .neq('id', workspaceId)
          .limit(1);
        if (ownedError) throw ownedError;
        const targetWorkspaces = (targetMemberships ?? []) as Array<{ workspace_id: string }>;
        if (
          targetWorkspaces.length === 0 ||
          targetWorkspaces.some((m) => m.workspace_id !== workspaceId) ||
          ownedElsewhere?.length
        ) {
          return errorResponse(
            req,
            'Este workspace não pode agir sobre os dados deste titular. O pedido deve partir do próprio titular.',
            403,
          );
        }
      }

      // Sobre terceiro, as ações só alcançam linhas deste workspace: um ex-membro de outro,
      // incluído aqui, ainda tem lá (ou sem workspace) dados que só ele pode pedir.
      const titular = {
        user_id: targetId,
        ...(targetId !== user.id && { workspace_id: workspaceId }),
      };

      // Log LGPD action for audit trail
      await supabaseAdmin.from('security_events').insert({
        event_type: `lgpd_${action}`,
        severity: action === 'delete_data' ? 'critical' : 'info',
        user_id: user.id,
        workspace_id: workspaceId,
        details: { target_user_id: targetId, scope, reason },
      });

      switch (action) {
        case 'export_data': {
          const exported = await exportSubject(supabaseAdmin as unknown as Db, titular, scope);
          // A conta de acesso só vai na exportação do próprio titular.
          if (scope === 'all' && targetId === user.id) {
            const { data: account, error: accountError } =
              await supabaseAdmin.auth.admin.getUserById(user.id);
            if (accountError) throw accountError;
            const { email, created_at, last_sign_in_at, user_metadata } = account.user;
            exported.data.account = [{ email, created_at, last_sign_in_at, user_metadata }];
            exported.counts.account = 1;
          }
          return jsonResponse(req, { action, user_id: targetId, ...exported });
        }

        case 'delete_data': {
          const { counts: deleted, failed } = await deleteSubject(
            supabaseAdmin as unknown as Db,
            titular,
            scope,
          );

          const itemsDeleted = Object.values(deleted).reduce((acc, n) => acc + n, 0);
          const { data: record } = await supabaseAdmin
            .from('data_deletion_requests')
            .insert({
              user_id: targetId,
              workspace_id: workspaceId,
              scope,
              reason: reason || 'LGPD right to erasure',
              // Com falha o pedido fica em aberto: não é exclusão concluída.
              status: failed.length ? 'pending' : 'completed',
              completed_at: failed.length ? null : new Date().toISOString(),
              error: failed.length ? `falha em: ${failed.join(', ')}` : null,
              items_deleted: itemsDeleted,
            })
            .select('id')
            .maybeSingle();

          return jsonResponse(req, {
            action,
            request_id: (record as { id?: string } | null)?.id ?? null,
            deleted,
            items_deleted: itemsDeleted,
            failed,
          });
        }

        case 'request_deletion': {
          const { data: created, error } = await supabaseAdmin
            .from('data_deletion_requests')
            .insert({
              user_id: targetId,
              workspace_id: workspaceId,
              scope,
              reason: reason || 'LGPD right to erasure',
              status: 'pending',
            })
            .select('id')
            .maybeSingle();
          if (error) {
            console.error('[lgpd-manager] falha ao registrar solicitação:', error);
            return errorResponse(req, 'Não foi possível registrar a solicitação', 500);
          }
          return jsonResponse(req, {
            action,
            request_id: (created as { id?: string } | null)?.id ?? null,
            status: 'pending',
            items_deleted: 0,
          });
        }

        case 'list_consents': {
          const { data } = await supabaseAdmin
            .from('consent_records')
            .select('*')
            .match(titular)
            .order('created_at', { ascending: false });
          return jsonResponse(req, { consents: data || [] });
        }

        case 'list_deletion_requests': {
          const { data } = await supabaseAdmin
            .from('data_deletion_requests')
            .select('*')
            .match(titular)
            .order('requested_at', { ascending: false });
          return jsonResponse(req, { requests: data || [] });
        }

        case 'revoke_consent':
        case 'consent_revoke': {
          if (!consent_id && !purpose) {
            return errorResponse(req, 'consent_id ou purpose é obrigatório', 400);
          }
          let revoke = supabaseAdmin
            .from('consent_records')
            .update({
              granted: false,
              revoked_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .match(titular);
          revoke = consent_id
            ? revoke.eq('id', consent_id)
            : revoke.eq('purpose', purpose as string);
          const { data: revoked, error } = await revoke.select('id');
          if (error) {
            console.error('[lgpd-manager] falha ao revogar consentimento:', error);
            return errorResponse(req, 'Não foi possível revogar o consentimento', 500);
          }
          return jsonResponse(req, {
            action,
            consent_id: consent_id ?? null,
            purpose: purpose ?? null,
            status: 'revoked',
            updated: (revoked || []).length,
          });
        }

        case 'consent_grant': {
          // O upsert casa por (user_id, purpose): sobre terceiro, não pode sobrescrever o
          // consentimento que ele deu fora deste workspace.
          if (targetId !== user.id) {
            const { data: existing, error: existingError } = await supabaseAdmin
              .from('consent_records')
              .select('workspace_id')
              .eq('user_id', targetId)
              .eq('purpose', purpose || 'general');
            if (existingError) throw existingError;
            const rows = (existing ?? []) as Array<{ workspace_id: string | null }>;
            if (rows.some((r) => r.workspace_id !== workspaceId)) {
              return errorResponse(
                req,
                'O titular registrou este consentimento fora deste workspace. Só ele pode alterá-lo.',
                403,
              );
            }
          }
          const { error } = await supabaseAdmin.from('consent_records').upsert(
            {
              user_id: targetId,
              workspace_id: workspaceId,
              purpose: purpose || 'general',
              consent_type: purpose || 'general',
              legal_basis: legal_basis || 'consent',
              granted: true,
              granted_at: new Date().toISOString(),
              revoked_at: null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id,purpose' },
          );
          if (error) {
            console.error('[lgpd-manager] falha ao registrar consentimento:', error);
            return errorResponse(req, 'Não foi possível registrar o consentimento', 500);
          }
          return jsonResponse(req, { action, status: 'granted' });
        }

        case 'anonymize': {
          const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(targetId));
          const ref = Array.from(new Uint8Array(digest))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('')
            .slice(0, 16);
          const { counts: anonymized, failed } = await anonymizeSubject(
            supabaseAdmin as unknown as Db,
            titular,
            ref,
          );

          // Nome de exibição na conta: só o próprio titular (a conta é global, não do workspace).
          if (targetId === user.id) {
            const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
              user_metadata: { full_name: null, name: null, avatar_url: null },
            });
            if (authError) {
              console.error('[lgpd-manager] falha ao anonimizar o perfil:', authError);
              failed.push('account');
            }
          }

          await supabaseAdmin.from('data_deletion_requests').insert({
            user_id: targetId,
            workspace_id: workspaceId,
            scope: 'all',
            reason: reason || 'LGPD anonymization',
            status: failed.length ? 'pending' : 'completed',
            completed_at: failed.length ? null : new Date().toISOString(),
            error: failed.length ? `falha em: ${failed.join(', ')}` : null,
            items_deleted: Object.values(anonymized).reduce((acc, n) => acc + n, 0),
          });

          return jsonResponse(req, {
            action,
            status: failed.length ? 'partial' : 'completed',
            anonymized,
            failed,
            ref,
          });
        }

        default:
          return errorResponse(req, 'Unknown action', 400);
      }
    } catch (error: unknown) {
      console.error('[lgpd-manager]', error);
      return errorResponse(req, 'Erro interno no gerenciador LGPD.', 500);
    }
  }),
);
