/**
 * Edge functions que um item de fila pode disparar via `payload._target_function`.
 *
 * Lista fechada: o payload é escrito pelo usuário e o `queue-worker` chama o destino
 * com a service_role. Hoje nenhum produtor usa o campo, por isso está vazia. Antes de
 * incluir um nome, confirme que o destino aceita o `workspace_id` do corpo como único
 * escopo.
 */
export const QUEUE_TARGET_FUNCTIONS: ReadonlySet<string> = new Set<string>();
