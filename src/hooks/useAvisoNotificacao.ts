import { useCallback } from 'react';
import { toast } from 'sonner';
import {
  avisoPermitido,
  carregarNotificacoes,
} from '@/lib/notifications/preferencias';

/**
 * Dispara aviso de sistema respeitando a matriz de notificações
 * (Settings › Notificações). Sem isso a pessoa desliga o aviso e ele continua
 * chegando — que era exatamente o defeito da matriz.
 */
export function useAvisoNotificacao() {
  return useCallback(
    async (
      evento: string,
      tipo: 'success' | 'error' | 'info' | 'warning',
      mensagem: string,
      descricao?: string,
    ) => {
      const valores = await carregarNotificacoes();
      if (!avisoPermitido(evento, valores)) return;
      toast[tipo](mensagem, descricao ? { description: descricao } : undefined);
    },
    [],
  );
}