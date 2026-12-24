/**
 * Classificação de erro do PostgREST para objetos que podem não existir.
 *
 * Por que existe: este repo tem histórico de migration registrada sem ter sido
 * executada (`ESTADO-ATUAL.md` §3) — 106 das 119 RPCs declaradas em `types.ts`
 * não existiam no banco medido em 16/08/2026. Tela que trata "função não existe"
 * como erro genérico esconde drift; tela que trata como lista vazia mente dizendo
 * "nenhum achado". As duas formas já custaram retrabalho aqui.
 *
 * Com isto o chamador distingue três situações e a tela pode dizer qual é.
 */

/** Estado de um objeto de banco do ponto de vista de quem tentou lê-lo. */
export type DisponibilidadeObjeto = 'ok' | 'ausente' | 'sem_permissao';

/**
 * Códigos que significam "o objeto não está no banco", não "deu erro".
 * `42P01` = undefined_table, `42883` = undefined_function;
 * `PGRST202`/`PGRST205` = PostgREST não achou a função/tabela no schema cache.
 */
const CODIGOS_AUSENTE = new Set(['42P01', '42883', 'PGRST202', 'PGRST204', 'PGRST205']);

/**
 * `42501` = insufficient_privilege: falta GRANT, ou o guard de administrador
 * levantou a exceção (`RAISE ... USING ERRCODE = '42501'`, padrão usado em
 * `admin_list_account_lockouts`).
 */
const CODIGOS_SEM_PERMISSAO = new Set(['42501']);

export interface ErroPostgrest {
  code?: string | null;
  message?: string | null;
}

/**
 * Classifica o erro do PostgREST.
 *
 * @returns `'ok'` quando não há erro, `'ausente'`/`'sem_permissao'` quando o erro
 *   descreve o estado do objeto, e `null` quando é erro de verdade — nesse caso o
 *   chamador deve estourar em vez de engolir.
 */
export function classificarErro(
  erro: ErroPostgrest | null | undefined,
): DisponibilidadeObjeto | null {
  if (!erro) return 'ok';
  const code = erro.code ?? '';
  if (CODIGOS_AUSENTE.has(code)) return 'ausente';
  if (CODIGOS_SEM_PERMISSAO.has(code)) return 'sem_permissao';
  const msg = (erro.message ?? '').toLowerCase();
  if (msg.includes('does not exist') || msg.includes('could not find the')) return 'ausente';
  if (msg.includes('permission denied') || msg.includes('acesso negado')) return 'sem_permissao';
  return null;
}

/**
 * Mensagem legível de um erro do PostgREST.
 *
 * O cliente devolve objeto simples (`{ code, message, details }`), não `Error`:
 * `err instanceof Error` é `false` e a tela acabava mostrando "erro desconhecido"
 * mesmo com a causa no `message`.
 */
export function mensagemErro(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err.length > 0) return err;
  if (err && typeof err === 'object') {
    const { message, details, code } = err as ErroPostgrest & { details?: string | null };
    if (typeof message === 'string' && message.length > 0) return message;
    if (typeof details === 'string' && details.length > 0) return details;
    if (typeof code === 'string' && code.length > 0) return `erro ${code}`;
  }
  return 'erro desconhecido';
}
