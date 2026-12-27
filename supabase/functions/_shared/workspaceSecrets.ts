// Leitura de segredo de integração por workspace (INT-001 de `docs/pendencias/_ordem.md`).
//
// `workspace_secrets.key_value` foi removida pela migration `20260405225419` e o
// valor passou a viver em `encrypted_value`, fora do alcance do navegador. Toda
// select nessa coluna voltava 400 no PostgREST, o `data` chegava nulo e a chave
// BYO do cliente era silenciosamente ignorada — ninguém via erro, só a fatura na
// chave da plataforma.
//
// O valor agora só sai pela função `workspace_secret_value()`, SECURITY DEFINER
// e concedida apenas ao `service_role`. Este helper é o caminho único: edges que
// precisam da chave chamam ele, e o contrato fica trancado por
// `src/test/segredo-workspace-servidor.test.ts`.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

/**
 * GUARD: cliente que pode ler segredo do workspace, ou `null`.
 *
 * A função do banco só atende `service_role`, mas metade dos chamadores tem em mãos o cliente do
 * usuário: a leitura era recusada, o erro era engolido e a conta caía na chave da plataforma. A
 * troca para `service_role` acontece aqui, e só depois de o cliente de quem chamou provar que
 * enxerga o workspace (a RLS de `workspace_members` devolve linha apenas para membro).
 */
async function clienteDoSegredo(
  supabase: SupabaseClient,
  workspaceId: string,
): Promise<SupabaseClient | null> {
  const { data, error } = await supabase
    .from('workspace_members')
    .select('workspace_id')
    .eq('workspace_id', workspaceId)
    .limit(1);
  if (error) console.error('[workspaceSecrets] falha ao conferir o workspace:', error.message);
  if (!data?.length) return null;
  const url = Deno.env.get('SUPABASE_URL');
  const chave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !chave) return supabase;
  return createClient(url, chave, { auth: { persistSession: false } });
}

async function lerSegredo(
  servico: SupabaseClient,
  workspaceId: string,
  keyName: string,
): Promise<string | null> {
  const { data, error } = await servico.rpc('workspace_secret_value', {
    p_workspace_id: workspaceId,
    p_key_name: keyName,
  });
  // Falha ao ler não é "sem chave cadastrada": fica no log, senão só a fatura mostra.
  if (error) console.error(`[workspaceSecrets] falha ao ler ${keyName}:`, error.message);
  return typeof data === 'string' && data.length > 0 ? data : null;
}

/** Valor do segredo, ou `null` quando o workspace não cadastrou / está vazio. */
export async function workspaceSecret(
  supabase: SupabaseClient,
  workspaceId: string | null | undefined,
  keyName: string,
): Promise<string | null> {
  if (!workspaceId || !keyName) return null;
  const servico = await clienteDoSegredo(supabase, workspaceId);
  return servico ? await lerSegredo(servico, workspaceId, keyName) : null;
}

/** Vários segredos de uma vez — um round-trip por chave, na ordem pedida. */
export async function workspaceSecrets<T extends string>(
  supabase: SupabaseClient,
  workspaceId: string | null | undefined,
  keyNames: readonly T[],
): Promise<Partial<Record<T, string>>> {
  const out: Partial<Record<T, string>> = {};
  const servico = workspaceId ? await clienteDoSegredo(supabase, workspaceId) : null;
  if (!workspaceId || !servico) return out;

  const entries = await Promise.all(
    keyNames.map(async (name) => [name, await lerSegredo(servico, workspaceId, name)] as const),
  );

  for (const [name, value] of entries) {
    if (value) out[name] = value;
  }
  return out;
}
