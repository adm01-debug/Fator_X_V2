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
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

/** Valor do segredo, ou `null` quando o workspace não cadastrou / está vazio. */
export async function workspaceSecret(
  supabase: SupabaseClient,
  workspaceId: string | null | undefined,
  keyName: string,
): Promise<string | null> {
  if (!workspaceId || !keyName) return null;

  // O cliente usado aqui precisa ser o de `service_role`: a função recusa
  // `anon` e `authenticated` no próprio banco.
  const { data, error } = await supabase.rpc('workspace_secret_value', {
    p_workspace_id: workspaceId,
    p_key_name: keyName,
  });

  if (error) return null;
  return typeof data === 'string' && data.length > 0 ? data : null;
}

/** Vários segredos de uma vez — um round-trip por chave, na ordem pedida. */
export async function workspaceSecrets<T extends string>(
  supabase: SupabaseClient,
  workspaceId: string | null | undefined,
  keyNames: readonly T[],
): Promise<Partial<Record<T, string>>> {
  const entries = await Promise.all(
    keyNames.map(
      async (name) => [name, await workspaceSecret(supabase, workspaceId, name)] as const,
    ),
  );

  const out: Partial<Record<T, string>> = {};
  for (const [name, value] of entries) {
    if (value) out[name] = value;
  }
  return out;
}
