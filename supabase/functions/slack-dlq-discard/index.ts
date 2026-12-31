/**
 * slack-dlq-discard
 * Admin-only. Marca itens "mortos" (attempts >= 5) como resolvidos com nota de descarte.
 */
import { createClient } from 'npm:@supabase/supabase-js@2.50.0';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
} from '../_shared/cors.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  parseBody,
} from '../_shared/mod.ts';
import { SlackDlqDiscardContracts } from '../_shared/contracts.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { ehAdminDoWorkspace } from './permissao.ts';

const MAX_ATTEMPTS = 5;

Deno.serve(
  handlerComTelemetria('slack-dlq-discard', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);
    const identifier = getRateLimitIdentifier(req);
    const rate = await checkRateLimit(identifier, RATE_LIMITS.light);
    if (!rate.allowed) return createRateLimitResponse(rate, getCorsHeaders(req));
    if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405);

    const authHeader = req.headers.get('Authorization') ?? '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    if (!token) return errorResponse(req, 'Missing bearer token', 401);

    const supabaseUrl = requireEnv('SUPABASE_URL');
    const anonKey = requireEnv('SUPABASE_ANON_KEY');
    const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');

    // Autentica user
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const {
      data: { user },
      error: userErr,
    } = await userClient.auth.getUser();
    if (userErr || !user) return errorResponse(req, 'Unauthorized', 401);

    // Antes: 400 `Invalid JSON body` para corpo nao-JSON e 400 `Invalid input` com
    // `details` do `flatten()` do zod. Agora e o 422 canonico com `fields[]`.
    const { data: parsed, error: validationError } = await parseBody(
      req,
      SlackDlqDiscardContracts,
      {
        defaultVersion: 'v1',
      },
    );
    if (validationError) return validationError;
    const { workspace_id } = parsed!;

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Verifica se é admin do workspace
    let isAdmin: boolean;
    try {
      isAdmin = await ehAdminDoWorkspace(userClient, user.id, workspace_id);
    } catch (err) {
      console.error('slack-dlq-discard is_workspace_admin error:', err);
      return errorResponse(req, 'Failed to check permission', 500);
    }
    if (!isAdmin) return errorResponse(req, 'Forbidden — admin only', 403);

    const nowIso = new Date().toISOString();
    const { data: updated, error: updErr } = await admin
      .from('slack_dispatch_dlq')
      .update({ resolved_at: nowIso, error: 'discarded_by_admin' })
      .eq('workspace_id', workspace_id)
      .is('resolved_at', null)
      .gte('attempts', MAX_ATTEMPTS)
      .select('id');

    if (updErr) {
      console.error('slack-dlq-discard update error:', updErr);
      return errorResponse(req, 'Failed to discard', 500);
    }

    return jsonResponse(req, { discarded: updated?.length ?? 0 });
  }),
);
