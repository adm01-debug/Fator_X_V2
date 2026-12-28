/**
 * Nexus Agents Studio — useNotifications Hook
 *
 * In-app notification management with unread count,
 * designed for the notification bell in the app header.
 */

import { useState, useEffect, useCallback } from 'react';
import {
  getInAppNotifications,
  markRead,
  markAllRead,
  type NotificationPayload,
} from '@/services/notificationEngineService';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

export function useNotifications(pollIntervalMs: number = 30000) {
  const [notifications, setNotifications] = useState<NotificationPayload[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { user } = useAuth();

  const refresh = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    try {
      const data = await getInAppNotifications(user.id, false, user.email);
      setNotifications(data);
      setUnreadCount(data.filter((n) => n.status === 'sent' || n.status === 'delivered').length);
      setError(null);
    } catch (e) {
      // Mantém o que já foi lido: falha não é "nenhuma notificação".
      setError(e instanceof Error ? e.message : 'Erro ao carregar notificações');
    } finally {
      setLoading(false);
    }
  }, [user?.id, user?.email]);

  // Trocou de usuário: a lista do anterior não pode sobreviver a uma leitura que falhe.
  useEffect(() => {
    setNotifications([]);
    setUnreadCount(0);
  }, [user?.id]);

  useEffect(() => {
    refresh();
    if (pollIntervalMs > 0) {
      const interval = setInterval(refresh, pollIntervalMs);
      return () => clearInterval(interval);
    }
  }, [refresh, pollIntervalMs]);

  const markOneRead = useCallback(async (id: string) => {
    try {
      await markRead(id);
    } catch {
      toast.error('Não foi possível marcar a notificação como lida');
      return;
    }
    setNotifications((prev) =>
      prev.map((n) =>
        n.id === id ? { ...n, status: 'read' as const, read_at: new Date().toISOString() } : n,
      ),
    );
    setUnreadCount((c) => Math.max(0, c - 1));
  }, []);

  const markAllAsRead = useCallback(async () => {
    if (!user?.id) return;
    const marcadas = await markAllRead(user.id, user.email);
    if (marcadas === 0) {
      // Nada mudou no banco (RLS ou outra aba): mostra o que está gravado.
      await refresh();
      return;
    }
    setNotifications((prev) =>
      prev.map((n) => ({ ...n, status: 'read' as const, read_at: new Date().toISOString() })),
    );
    setUnreadCount(0);
  }, [user?.id, user?.email, refresh]);

  return {
    notifications,
    unreadCount,
    loading,
    error,
    refresh,
    markOneRead,
    markAllAsRead,
  };
}
