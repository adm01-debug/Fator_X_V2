/**
 * ═══════════════════════════════════════════════════════════════
 * RLS Persona Tests — Shared Setup Helpers
 * ═══════════════════════════════════════════════════════════════
 * Opt-in via SUPABASE_SERVICE_ROLE_KEY env var. Sem credencial, a
 * suite se auto-pula LOCALMENTE, com a mensagem dizendo qual variavel
 * falta. Em CI (ou com RLS_TESTS_REQUIRED), a falta de credencial passa
 * a FALHAR: um verificador que nao verificou nada nao pode reportar
 * sucesso, senao o unico teste da fronteira entre clientes fica verde
 * sem ter rodado. Para pular de proposito em CI: RLS_TESTS_REQUIRED=0.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.EXTERNAL_SUPABASE_SERVICE_ROLE_KEY ?? '';

const SUPABASE_URL =
  process.env.SUPABASE_URL ??
  process.env.EXTERNAL_SUPABASE_URL ??
  process.env.VITE_SUPABASE_URL ??
  '';

const ANON_KEY =
  process.env.SUPABASE_ANON_KEY ??
  process.env.SUPABASE_PUBLISHABLE_KEY ??
  process.env.EXTERNAL_SUPABASE_ANON_KEY ??
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  '';

// A condicao depende de tres variaveis, e cada uma aceita de 2 a 4 nomes
// alternativos (acima). Dizer "falta SUPABASE_SERVICE_ROLE_KEY" quando o que
// falta e a URL transforma o diagnostico em adivinhacao, por isso cada grupo
// ausente e nomeado separadamente, com seus alias.
export const RLS_MISSING_VARS: string[] = [
  SERVICE_KEY ? '' : 'SUPABASE_SERVICE_ROLE_KEY (ou EXTERNAL_SUPABASE_SERVICE_ROLE_KEY)',
  SUPABASE_URL ? '' : 'SUPABASE_URL (ou EXTERNAL_SUPABASE_URL, VITE_SUPABASE_URL)',
  ANON_KEY
    ? ''
    : 'SUPABASE_ANON_KEY (ou SUPABASE_PUBLISHABLE_KEY, EXTERNAL_SUPABASE_ANON_KEY, VITE_SUPABASE_PUBLISHABLE_KEY)',
].filter(Boolean);

export const RLS_TESTS_ENABLED = RLS_MISSING_VARS.length === 0;

export const RLS_SKIP_REASON = RLS_TESTS_ENABLED
  ? ''
  : `RLS tests skipped — variaveis ausentes: ${RLS_MISSING_VARS.join('; ')}.`;

/**
 * Decide se a ausencia de credencial e erro ou skip.
 * RLS_TESTS_REQUIRED tem a palavra final (inclusive para desligar a exigencia
 * em execucao local de `act`, onde CI vem definido sem ser CI de verdade);
 * sem ela, vale a presenca de CI.
 */
export function rlsTestsRequired(env: Record<string, string | undefined>): boolean {
  const explicito = env.RLS_TESTS_REQUIRED;
  if (explicito !== undefined && explicito !== '') {
    return explicito !== '0' && explicito.toLowerCase() !== 'false';
  }
  return Boolean(env.CI);
}

export const RLS_TESTS_REQUIRED = rlsTestsRequired(process.env);

if (RLS_TESTS_REQUIRED && !RLS_TESTS_ENABLED) {
  throw new Error(
    `Testes de RLS exigidos neste ambiente e sem credencial para rodar. ` +
      `Variaveis ausentes: ${RLS_MISSING_VARS.join('; ')}. ` +
      `Defina-as nos secrets do job, ou RLS_TESTS_REQUIRED=0 para pular de proposito.`,
  );
}

export interface TestUser {
  id: string;
  email: string;
  jwt: string;
  client: SupabaseClient;
}

export function getServiceClient(): SupabaseClient {
  if (!RLS_TESTS_ENABLED) {
    throw new Error('Service client requested but RLS tests not enabled.');
  }
  return createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function getAuthedClient(jwt: string): SupabaseClient {
  return createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

/** Create a synthetic, email-confirmed test user and return an authed client. */
export async function createTestUser(emailPrefix: string): Promise<TestUser> {
  const service = getServiceClient();
  const email = `${emailPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@rls-tests.invalid`;
  const password = `Test!${Math.random().toString(36).slice(2)}Aa1`;

  const { data: created, error: createErr } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (createErr || !created.user) {
    throw new Error(`createTestUser failed: ${createErr?.message ?? 'no user'}`);
  }

  const anon = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: signIn, error: signErr } = await anon.auth.signInWithPassword({ email, password });
  if (signErr || !signIn.session) {
    throw new Error(`signIn failed: ${signErr?.message ?? 'no session'}`);
  }

  return {
    id: created.user.id,
    email,
    jwt: signIn.session.access_token,
    client: getAuthedClient(signIn.session.access_token),
  };
}

export async function deleteTestUser(userId: string): Promise<void> {
  const service = getServiceClient();
  await service.auth.admin.deleteUser(userId).catch(() => undefined);
}
