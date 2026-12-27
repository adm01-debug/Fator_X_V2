/**
 * Nexus Agents Studio — Shared Auth Helper (HARDENED)
 * FIX P2-01: x-workspace-id header support
 * FIX P2-02: HMAC-based API key validation (constant-time)
 */

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { errorResponse } from './cors.ts';
import { constantTimeEqual } from './security.ts';
import { registrarIdentidade } from './requestIdentity.ts';

export interface AuthResult {
  user: { id: string; email?: string; role?: string };
  supabase: SupabaseClient;
  supabaseAdmin: SupabaseClient;
  workspaceId: string | null;
  error: null;
}

export interface AuthError {
  user: null;
  supabase: null;
  supabaseAdmin: null;
  workspaceId: null;
  error: Response;
}

export type AuthResponse = AuthResult | AuthError;

/**
 * Create user-scoped and admin Supabase clients.
 */
export function createSupabaseClients(authHeader: string): {
  supabase: SupabaseClient;
  supabaseAdmin: SupabaseClient;
} {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
    throw new Error(
      'Missing required env vars: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY',
    );
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

  return { supabase, supabaseAdmin };
}

/**
 * Create admin-only Supabase client (no user context).
 */
export function createAdminClient(): SupabaseClient {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error('Missing required env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY');
  }

  return createClient(supabaseUrl, supabaseServiceKey);
}

/**
 * Authenticate request and return user + clients.
 * P2-01: Now accepts x-workspace-id header for explicit workspace selection.
 *
 * Etapa 096 do `docs/qa/04-PLANO.md` (SEC-10): a checagem de workspace passou a ser
 * o PADRAO, nao um opt-in. Antes, `options: { requireWorkspace?: boolean }` com o
 * default `{}` significava que quem esquecia a opcao recebia `workspaceId: null` sem
 * erro — e a function seguia operando sobre o `workspace_id` que o cliente mandou no
 * corpo, com a RLS como ultima defesa. Quem realmente nao tem workspace (job interno
 * com service_role, health-check) pede a excecao explicitamente com
 * `allowNoWorkspace: true` — e o pedido fica visivel no grep.
 *
 * `requireWorkspace` continua aceito como sinonimo: as chamadas que ja o usavam nao
 * mudam de comportamento.
 */
export async function authenticateRequest(
  req: Request,
  options: { requireWorkspace?: boolean; allowNoWorkspace?: boolean } = {},
): Promise<AuthResponse> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return {
      user: null,
      supabase: null,
      supabaseAdmin: null,
      workspaceId: null,
      error: errorResponse(req, 'Missing Authorization header', 401),
    };
  }

  const { supabase, supabaseAdmin } = createSupabaseClients(authHeader);
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      user: null,
      supabase: null,
      supabaseAdmin: null,
      workspaceId: null,
      error: errorResponse(req, 'Invalid or expired token', 401),
    };
  }

  // P2-01: Support explicit workspace via header
  let workspaceId: string | null = req.headers.get('x-workspace-id');

  // Etapa 096: verificar sempre, exceto quando o chamador abriu a excecao.
  if (!options.allowNoWorkspace || options.requireWorkspace || workspaceId) {
    const permitido = await workspaceDoUsuario(supabase, user.id, workspaceId);

    if (!permitido) {
      return {
        user: null,
        supabase: null,
        supabaseAdmin: null,
        workspaceId: null,
        error: errorResponse(
          req,
          workspaceId
            ? 'User is not a member of the specified workspace'
            : 'No workspace found for user',
          403,
        ),
      };
    }
    workspaceId = permitido;
  }

  registrarIdentidade(req, { userId: user.id, workspaceId });
  return {
    user: { id: user.id, email: user.email, role: user.role },
    supabase,
    supabaseAdmin,
    workspaceId,
    error: null,
  };
}

/**
 * Workspace em que o usuário trabalha: o `pedido`, se ele participa dele, ou o de filiação mais antiga.
 * `null` = não participa. Vale a mesma união da RLS (`get_user_workspace_ids`): membro ou dono. Só com
 * `workspace_members`, o dono sem linha própria via os dados na tela e levava 403 na edge.
 */
export async function workspaceDoUsuario(
  supabase: SupabaseClient,
  userId: string,
  pedido?: string | null,
): Promise<string | null> {
  const query = supabase.from('workspace_members').select('workspace_id').eq('user_id', userId);
  if (pedido) query.eq('workspace_id', pedido);

  // Etapa 099 do `docs/qa/04-PLANO.md` (SEC-10), causa raiz. Aqui havia
  // `.limit(1).maybeSingle()` SEM `order()`: para quem participa de mais de um
  // workspace, o Postgres devolvia um qualquer, e podia devolver outro no pedido
  // seguinte. Centralizar a resolucao neste helper (o que as edges de rerank
  // passaram a fazer) nao resolvia nada enquanto a escolha aqui continuasse
  // arbitraria — so movia o sorteio para um lugar so.
  //
  // `id` e o unico desempate garantido: `invited_at` e `created_at` sao NULAVEIS
  // nesta tabela (medido no schema de producao em 02/12/2026). `invited_at` primeiro
  // para a escolha ser a filiacao mais antiga, que e o que um humano espera de
  // "o meu workspace".
  //
  // Nao muda comportamento para quem tem um workspace so, que e 100% dos usuarios
  // hoje (medido: 0 usuarios em 2+ workspaces). Torna estavel o caso que existir.
  const { data: membership } = await query
    .order('invited_at', { ascending: true, nullsFirst: true })
    .order('id', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (membership?.workspace_id) return membership.workspace_id;

  const proprios = supabase.from('workspaces').select('id').eq('owner_id', userId);
  if (pedido) proprios.eq('id', pedido);
  const { data: proprio } = await proprios
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
    .limit(1)
    .maybeSingle();
  return proprio?.id ?? null;
}

/**
 * Quick auth check — returns user ID or null.
 */
export async function getAuthUserId(req: Request): Promise<string | null> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return null;

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !supabaseAnonKey) return null;

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

/**
 * Validate an API key (header x-api-key) against public.api_keys.key_hash.
 * Chave com `expires_at` vencido é recusada; sem `expires_at` não vence.
 * The hash format must match src/services/securityService.ts (createApiKey): SHA-256 hex.
 */
export async function validateApiKey(
  req: Request,
): Promise<{ valid: boolean; workspaceId: string | null; agentId: string | null }> {
  const apiKey = req.headers.get('x-api-key');
  if (!apiKey) return { valid: false, workspaceId: null, agentId: null };

  const supabaseAdmin = createAdminClient();
  const keyHash = await hashApiKey(apiKey);

  const { data } = await supabaseAdmin
    .from('api_keys')
    .select('workspace_id, agent_id, key_hash, expires_at')
    .eq('key_hash', keyHash)
    .eq('is_active', true)
    .maybeSingle();

  if (!data || !constantTimeEqual(keyHash, data.key_hash as string)) {
    return { valid: false, workspaceId: null, agentId: null };
  }
  // Negado por padrão: data ilegível também recusa.
  if (data.expires_at && !(Date.parse(data.expires_at as string) > Date.now())) {
    return { valid: false, workspaceId: null, agentId: null };
  }
  return { valid: true, workspaceId: data.workspace_id, agentId: data.agent_id };
}

/**
 * Validate workspace membership for a user.
 */
export async function validateWorkspaceMembership(
  supabaseAdmin: SupabaseClient,
  userId: string,
  workspaceId: string,
): Promise<boolean> {
  return (await workspaceDoUsuario(supabaseAdmin, userId, workspaceId)) !== null;
}

// SHA-256 hex — mesmo formato de createApiKey (src/services/securityService.ts). Sem HMAC: a chave é
// criada no navegador, que não tem acesso a segredo do servidor.
async function hashApiKey(key: string): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
