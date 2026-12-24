/**
 * Entidades cujo dado pertence a outro sistema do ecossistema: o DataHub lista e
 * consulta, mas quem grava é o dono. Espelho de WRITE_LOCKED_ENTITIES em
 * supabase/functions/datahub-query/index.ts, que recusa as 4 ações de escrita.
 */
export const DATAHUB_WRITE_LOCKED_ENTITIES: Record<string, string> = {
  cliente: 'Singu',
  fornecedor: 'Singu',
  transportadora: 'Singu',
  produto: 'Promo Gifts',
  colaborador: 'Departamento Pessoal',
  conversa_whatsapp: 'Zapp',
};

/**
 * Exclusão física não existe no DataHub, para nenhuma entidade — inclusive as que
 * o Fator X é dono. Separado da trava de escrita porque aqui não há exceção: quem
 * apaga um registro é o sistema dono do dado, nunca o DataHub.
 */
export const DATAHUB_DELETE_MESSAGE =
  'O DataHub não exclui registros: a exclusão é feita no sistema dono do dado.';

export function datahubWriteLockOwner(entityId: string | null | undefined): string | null {
  if (!entityId) return null;
  return DATAHUB_WRITE_LOCKED_ENTITIES[entityId] ?? null;
}

export function isDatahubWriteLocked(entityId: string | null | undefined): boolean {
  return datahubWriteLockOwner(entityId) !== null;
}

export function datahubWriteLockMessage(entityId: string | null | undefined): string {
  const owner = datahubWriteLockOwner(entityId);
  return owner ? `Somente leitura: este dado pertence ao ${owner} e só muda lá.` : '';
}
