/**
 * SlackTestBroadcastButton — Fase 5
 * Dispara um alerta de teste em todas as rotas ativas para popular o health card.
 */
import { useMutation } from "@tanstack/react-query";
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { Button } from "@/components/ui/button";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { useCurrentWorkspace } from "@/hooks/useCurrentWorkspace";

interface RespostaBroadcast {
  skipped?: boolean;
  results?: Array<{ channel: string; ok: boolean; error?: string }>;
}

/** Diz o que saiu de fato: a função responde 200 também quando nenhum canal recebeu. */
function avisarResultado(data: unknown) {
  const { skipped, results = [] } = (data ?? {}) as RespostaBroadcast;
  const enviados = results.filter((r) => r.ok).length;
  if (skipped || results.length === 0) {
    toast.warning("Nada foi enviado: não há rota ativa para alertas neste workspace.");
    return;
  }
  const recusados = results.filter((r) => !r.ok);
  const motivo = recusados.every((r) => r.error === "below_min_severity")
    ? "as rotas só aceitam alertas mais graves que o de teste"
    : (recusados.find((r) => r.error !== "below_min_severity")?.error ?? "recusado pelo Slack");
  if (enviados === 0) toast.error(`Nenhum canal recebeu o teste: ${motivo}.`);
  else if (recusados.length > 0)
    toast.warning(`${enviados} de ${results.length} canais receberam o teste; no restante, ${motivo}.`);
  else toast.success(`Teste enviado para ${enviados} ${enviados === 1 ? "canal" : "canais"}.`);
}

export function SlackTestBroadcastButton() {
  const { workspaceId } = useCurrentWorkspace();

  const broadcast = useMutation({
    mutationFn: async () => {
      if (!workspaceId) throw new Error("Workspace não identificado");
      const { data, error } = await supabaseExternal.functions.invoke("slack-alert-dispatcher", {
        body: {
          test: true,
          alert: {
            workspace_id: workspaceId,
            category: "custom",
            severity: "info",
            title: "Teste de broadcast",
            description: "Este é um broadcast de teste enviado pelo Nexus.",
            metadata: { origin: "manual_broadcast" },
          },
        },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: avisarResultado,
    onError: (err) => toast.error(err instanceof Error ? err.message : "Falha no broadcast"),
  });

  return (
    <Button
      size="sm"
      variant="outline"
      onClick={() => broadcast.mutate()}
      disabled={broadcast.isPending}
    >
      <Send className="h-3.5 w-3.5 mr-1" />
      {broadcast.isPending ? "Enviando…" : "Broadcast de teste"}
    </Button>
  );
}
