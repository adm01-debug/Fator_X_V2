type ClienteRpc = {
  rpc(
    funcao: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

/**
 * Recebe o client do USUÁRIO: `is_workspace_admin` compara `_user_id` com
 * `auth.uid()`, que é vazio com a service_role.
 */
export async function ehAdminDoWorkspace(
  userClient: ClienteRpc,
  userId: string,
  workspaceId: string,
): Promise<boolean> {
  const { data, error } = await userClient.rpc('is_workspace_admin', {
    _user_id: userId,
    _workspace_id: workspaceId,
  });
  if (error) throw new Error(error.message);
  return data === true;
}
