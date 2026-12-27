/**
 * slack-verify-connection
 *
 * Chama auth.test com o SLACK_BOT_TOKEN, valida e grava
 * `slack_workspace_config` do workspace do usuário.
 * Requer JWT do usuário (verify_jwt=true padrão).
 */
import { createClient } from 'npm:@supabase/supabase-js@2.50.0';
import {
  handleCorsPreflight,
  getCorsHeaders,
  jsonResponse,
  errorResponse,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  parseBody,
} from '../_shared/mod.ts';
import { SlackVerifyConnectionContracts } from '../_shared/contracts.ts';
import { slackApiCall } from '../_shared/slack.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

Deno.serve(handlerComTelemetria('slack-verify-connection', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405);

  // Rate limiting — Etapa 14
  const auth = req.headers.get('Authorization');
  if (!auth) return errorResponse(req, 'Unauthorized', 401);

  // Antes: 400 `Invalid payload` com `details` do `flatten()` do zod (ou a string
  // do erro quando o corpo nem era JSON). Agora e o 422 canonico com `fields[]`.
  const { data: body, error: validationError } = await parseBody(
    req,
    SlackVerifyConnectionContracts,
    { defaultVersion: 'v1' },
  );
  if (validationError) return validationError;

  // requireEnv — fail-fast se não configurado (Etapa 13)
  requireEnv('SLACK_BOT_TOKEN');
  requireEnv('SLACK_SIGNING_SECRET');
  const supabaseUrl = requireEnv('SUPABASE_URL');
  const supabaseAnonKey = requireEnv('SUPABASE_ANON_KEY');
  const supabaseServiceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: auth } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) return errorResponse(req, 'Unauthorized', 401);

  const identifier = getRateLimitIdentifier(req, userData.user.id);
  const rate = await checkRateLimit(identifier, RATE_LIMITS.standard);
  if (!rate.allowed) return createRateLimitResponse(rate, getCorsHeaders(req));

  const svc = createClient(supabaseUrl, supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Com o client do usuário: `is_workspace_admin` compara `_user_id` com `auth.uid()`, que é vazio
  // na service_role, e respondia 403 até para o administrador.
  const { data: isAdmin, error: rbacErr } = await userClient.rpc('is_workspace_admin', {
    _workspace_id: body!.workspace_id,
    _user_id: userData.user.id,
  });
  if (rbacErr || !isAdmin) return errorResponse(req, 'Forbidden', 403);

  let authTest;
  try {
    authTest = await slackApiCall<{
      team_id: string;
      team: string;
      user_id: string;
      user: string;
      bot_id?: string;
    }>('auth.test', {});
  } catch (err) {
    console.error('slack-verify-connection auth.test failed', err);
    return errorResponse(req, 'Falha ao verificar Slack', 502);
  }
  if (!authTest.ok) {
    return errorResponse(req, `Slack rejeitou o token: ${authTest.error}`, 400);
  }

  const at = authTest as unknown as {
    team_id: string;
    team: string | null;
    user_id: string;
    user: string | null;
  };
  const teamId = at.team_id;
  const teamName = at.team;
  const botUserId = at.user_id;
  const botName = at.user;

  const { error: upErr } = await svc.from('slack_workspace_config').upsert(
    {
      workspace_id: body!.workspace_id,
      slack_team_id: teamId,
      slack_team_name: teamName,
      bot_user_id: botUserId,
      bot_display_name: botName,
      installed_at: new Date().toISOString(),
      last_verified_at: new Date().toISOString(),
      is_active: true,
    },
    { onConflict: 'workspace_id' },
  );
  if (upErr) {
    console.error('slack-verify-connection upsert failed', upErr);
    return errorResponse(req, 'Falha ao salvar configuração', 500);
  }

  const { error: auditErr } = await svc.from('audit_events').insert({
    workspace_id: body!.workspace_id,
    user_id: userData.user.id,
    event_type: 'slack_integration',
    action: 'workspace_verified',
    resource_type: 'slack_workspace_config',
    resource_id: teamId,
    metadata: { team_name: teamName, bot_name: botName },
  });
  // Não derruba a verificação, mas buraco na trilha de auditoria tem de aparecer no log.
  if (auditErr) console.error('slack-verify-connection auditoria não gravada', auditErr.message);

  return jsonResponse(req, {
    ok: true,
    team_id: teamId,
    team_name: teamName,
    bot_user_id: botUserId,
    bot_name: botName,
  });
}));
