/**
 * Quem fez a requisição, para a telemetria.
 *
 * `edge_invocations`, `traces` e `spans` só são legíveis pelo dono da linha ou pelo workspace; gravar
 * sem `user_id`/`workspace_id` enche a tabela e nenhuma tela consegue ler. `authenticateRequest` já
 * conhece os dois e registra aqui; quem confere o usuário por conta própria chama
 * `registrarIdentidade` depois do `getUser()`. Só entra identidade já validada, nunca o que veio no
 * corpo ou num token não conferido.
 */
export interface IdentidadeDaRequisicao {
  userId: string;
  workspaceId?: string | null;
}

const porRequisicao = new WeakMap<Request, IdentidadeDaRequisicao>();

export function registrarIdentidade(req: Request, identidade: IdentidadeDaRequisicao): void {
  porRequisicao.set(req, identidade);
}

export function identidadeDaRequisicao(req: Request): IdentidadeDaRequisicao | null {
  return porRequisicao.get(req) ?? null;
}
