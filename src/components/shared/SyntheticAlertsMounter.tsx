/**
 * SyntheticAlertsMounter — global toast on synthetic check failures.
 * Subscribes to realtime inserts on `synthetic_results` with success=false.
 */
import { useEffect } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export function SyntheticAlertsMounter() {
  const { user } = useAuth();
  // Identidade, nao o objeto: o refresh de token entrega um `user` novo com o
  // mesmo id, e o efeito remontaria (etapa 270).
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel("synthetic-alerts")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "synthetic_results", filter: "success=eq.false" },
        (payload) => {
          const row = payload.new as { check_id: string; error_message: string | null; latency_ms: number | null };
          toast.error("Synthetic check falhou", {
            description: row.error_message ?? `Latência ${row.latency_ms}ms acima do threshold`,
            duration: 8000,
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);

  return null;
}
