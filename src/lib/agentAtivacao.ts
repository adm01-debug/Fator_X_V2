const PUBLISHED_STATUSES = ['production', 'active', 'monitoring'] as const;

export function isPublishedStatus(status: string | null | undefined): boolean {
  return status != null && (PUBLISHED_STATUSES as readonly string[]).includes(status);
}

export const PUBLISH_APPROVAL_MESSAGE =
  'Este agente precisa da aprovação do Abner para ser publicado.';
export const PUBLISH_NOT_APPLIED_MESSAGE =
  'A publicação não foi aplicada: este agente precisa da aprovação do Abner para ser publicado.';
export const PUBLISH_ERROR_GENERIC =
  'Não foi possível salvar a publicação do agente:';
