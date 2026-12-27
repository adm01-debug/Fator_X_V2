import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

type Payload = { new?: Record<string, unknown>; old?: Record<string, unknown> };
type Resposta = { data: Record<string, unknown>[] | null; error: Error | null };

const { filtros, canais, estado } = vi.hoisted(() => ({
  filtros: [] as { tabela: string; metodo: string; args: unknown[] }[],
  canais: new Map<string, (payload: Payload) => void>(),
  estado: { respostas: {} as Record<string, () => Promise<Resposta>> },
}));

// O drawer lê e assina pelo client EXTERNO: mockar o de auth deixava a consulta e os
// três canais batendo no client real, e o vazio da tela era só o valor inicial.
vi.mock("@/integrations/supabase/externalClient", () => {
  const from = (tabela: string) => {
    const cadeia: Record<string, unknown> = {};
    for (const metodo of ["select", "in", "eq", "order"]) {
      cadeia[metodo] = (...args: unknown[]) => {
        filtros.push({ tabela, metodo, args });
        return cadeia;
      };
    }
    cadeia.limit = () => estado.respostas[tabela]?.() ?? Promise.resolve({ data: [], error: null });
    return cadeia;
  };
  const channel = (nome: string) => {
    const canal = {
      on: (_tipo: string, alvo: { event: string }, cb: (payload: Payload) => void) => {
        canais.set(`${nome}:${alvo.event}`, cb);
        return canal;
      },
      subscribe: () => canal,
    };
    return canal;
  };
  return { supabaseExternal: { from, channel, removeChannel: vi.fn() } };
});

vi.mock("@/lib/notifications/preferencias", () => ({
  avisoPermitido: () => false,
  carregarNotificacoes: () => Promise.resolve({}),
  notificarMudanca: vi.fn(),
  observarNotificacoes: () => () => {},
}));

import { NotificationsDrawer } from "@/components/shared/NotificationsDrawer";

function renderWithProviders() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NotificationsDrawer />
    </QueryClientProvider>
  );
}

const ALERTA = {
  id: "a1",
  title: "Orçamento estourado",
  message: "Passou de 100%",
  severity: "critical",
  is_resolved: false,
  created_at: "2026-12-20T10:00:00Z",
};
const TRACE = {
  id: "t1",
  event: "tool_failed",
  level: "warning",
  created_at: "2026-12-20T11:00:00Z",
  metadata: {},
};

beforeEach(() => {
  filtros.length = 0;
  canais.clear();
  estado.respostas = {};
});

describe("NotificationsDrawer", () => {
  it("renders bell button", () => {
    renderWithProviders();
    expect(screen.getByLabelText(/Notificações/)).toBeInTheDocument();
  });

  it("opens drawer and shows empty state", async () => {
    renderWithProviders();
    await userEvent.click(screen.getByLabelText(/Notificações/));
    expect(screen.getByText("Notificações")).toBeInTheDocument();
    // Só depois das duas consultas responderem vazio é que "nenhuma" é um resultado.
    await vi.waitFor(() => expect(filtros.some((f) => f.tabela === "alerts" && f.metodo === "order")).toBe(true));
    expect(await screen.findByText("Nenhuma notificação")).toBeInTheDocument();
  });

  it("does not show mark-all-read when empty", async () => {
    renderWithProviders();
    await userEvent.click(screen.getByLabelText(/Notificações/));
    expect(screen.queryByText("Marcar como lidas")).not.toBeInTheDocument();
  });

  it("mapeia alerta aberto e trace em notificação, do mais novo para o mais antigo", async () => {
    estado.respostas = {
      alerts: () => Promise.resolve({ data: [ALERTA], error: null }),
      agent_traces: () => Promise.resolve({ data: [TRACE], error: null }),
    };
    renderWithProviders();
    await userEvent.click(screen.getByLabelText(/Notificações/));

    const alerta = await screen.findByText("Orçamento estourado");
    const trace = screen.getByText("tool_failed");
    expect(trace.compareDocumentPosition(alerta) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Passou de 100%")).toBeInTheDocument();
    expect(screen.getByText("critical")).toBeInTheDocument();
    expect(screen.getByText("warning")).toBeInTheDocument();
    expect(screen.getByText("Marcar como lidas")).toBeInTheDocument();
    expect(screen.queryByText("Nenhuma notificação")).not.toBeInTheDocument();

    expect(filtros).toContainEqual({ tabela: "alerts", metodo: "eq", args: ["is_resolved", false] });
    expect(filtros).toContainEqual({
      tabela: "agent_traces",
      metodo: "in",
      args: ["level", ["warning", "error", "critical"]],
    });
  });

  it("consulta que falha mostra o estado de erro, não 'Nenhuma notificação'", async () => {
    estado.respostas = { agent_traces: () => Promise.reject(new Error("sem rede")) };
    renderWithProviders();
    await userEvent.click(screen.getByLabelText(/Notificações/));
    expect(await screen.findByRole("button", { name: /tentar de novo/i })).toBeInTheDocument();
    expect(screen.queryByText("Nenhuma notificação")).not.toBeInTheDocument();
  });

  it("evento realtime entra no contador do sino, e o mesmo id não conta duas vezes", () => {
    renderWithProviders();
    expect(screen.getByLabelText("Notificações")).toBeInTheDocument();
    const receber = canais.get("notifications-traces:INSERT");
    const linha = { id: "rt1", event: "falhou", level: "error", created_at: "2026-12-20T12:00:00Z" };
    act(() => receber?.({ new: linha }));
    act(() => receber?.({ new: linha }));
    expect(screen.getByLabelText("Notificações (1)")).toBeInTheDocument();

    act(() =>
      canais.get("notifications-evals:UPDATE")?.({
        old: { status: "running" },
        new: { id: "e1", status: "completed", name: "Regressão", pass_rate: 0.8 },
      }),
    );
    expect(screen.getByLabelText("Notificações (2)")).toBeInTheDocument();
  });

  it("unmounts without errors", () => {
    const { unmount } = renderWithProviders();
    expect(() => unmount()).not.toThrow();
  });
});
