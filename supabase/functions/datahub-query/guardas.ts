/**
 * Regras puras das ações novas do DataHub. Ficam fora do `index.ts` para poderem
 * ser testadas sem rede nem sessão (`guardas.test.ts`).
 */

/**
 * Ação `execute_sql` (aba Query): só aceita uma instrução e só de leitura.
 *
 * SQL livre contra o banco de outro sistema é o caminho mais curto para estrago:
 * o DataHub, por decisão do dono, **só espelha** os cadastros. Comentários são
 * removidos antes da checagem para `SELECT 1 -- nota` não virar falso negativo,
 * e o `;` no meio é recusado para impedir empilhamento de instruções.
 */
export function vereditoDoSql(sqlBruto: string): { ok: boolean; motivo?: string } {
  const sql = sqlBruto.trim().replace(/;\s*$/, '');
  if (!sql) return { ok: false, motivo: 'sql é obrigatório' };
  const semComentario = sql.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  if (/;/.test(semComentario)) return { ok: false, motivo: 'Envie uma única instrução SQL' };
  if (!/^\s*(select|with)\b/i.test(semComentario)) {
    return {
      ok: false,
      motivo:
        'O Query Builder é somente leitura: use SELECT ou WITH. O DataHub espelha os cadastros, não altera a origem.',
    };
  }
  // `WITH x AS (DELETE ... RETURNING *) SELECT` começa com WITH e grava. O texto entre aspas
  // sai antes da checagem para `WHERE acao = 'delete'` continuar válido.
  const semTexto = semComentario.replace(/'(?:[^']|'')*'/g, "''").replace(/"(?:[^"]|"")*"/g, '""');
  const escrita = semTexto.match(
    /\b(insert|update|delete|merge|truncate|alter|drop|create|grant|revoke|call|copy|into)\b/i,
  );
  if (escrita) {
    return {
      ok: false,
      motivo: `O Query Builder é somente leitura: ${escrita[1].toUpperCase()} não é aceito.`,
    };
  }
  return { ok: true };
}

/**
 * Ação `identity_resolution` (aba Identity): descobre o que o usuário digitou.
 *
 * Um CNPJ com máscara tem 14 dígitos e um CPF tem 11 — a contagem é feita só nos
 * dígitos, senão `12.345.678/0001-95` cairia em "nome".
 */
export function tipoDeChave(
  consulta: string,
  informado = 'auto',
): 'cnpj' | 'cpf' | 'email' | 'phone' | 'name' {
  if (informado === 'cnpj' || informado === 'cpf' || informado === 'email') return informado;
  if (informado === 'phone' || informado === 'name') return informado;
  const so = consulta.replace(/[^0-9]/g, '');
  if (/^\d{14}$/.test(so)) return 'cnpj';
  if (/^\d{11}$/.test(so)) return 'cpf';
  if (/@/.test(consulta)) return 'email';
  if (/^\+?\d{10,15}$/.test(so)) return 'phone';
  return 'name';
}

/** Tamanho de página pedido como `limit` (nome que o front usa); `undefined` quando não veio. */
export function limitePedido(corpo: object): number | undefined {
  const limite = Number((corpo as { limit?: unknown }).limit);
  return Number.isInteger(limite) && limite > 0 ? Math.min(limite, 1000) : undefined;
}

/** Diz por que a origem não respondeu ao `exec_sql`: cada caso se resolve em um lugar diferente. */
export function motivoDoExecSql(erro: { code?: string; message: string }): string {
  if (erro.code === 'PGRST202') return 'O projeto não tem a função exec_sql';
  if (erro.code === '42501')
    return 'O projeto não autoriza a chave do DataHub a consultar as políticas';
  return erro.message;
}
