import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import SettingsPage from "@/pages/SettingsPage";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/hooks/use-data", () => ({
  useWorkspaceId: () => ({ data: "ws-1" }),
  useWorkspace: () => ({ data: { id: "ws-1", name: "WS" }, isLoading: false }),
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.c" }, signOut: vi.fn() }),
}));
vi.mock("@/components/integrations/Bitrix24Connect", () => ({
  Bitrix24Connect: () => <div>B24 connect</div>,
}));
vi.mock("@/components/integrations/Bitrix24WebhookPanel", () => ({
  Bitrix24WebhookPanel: () => <div>B24 webhooks</div>,
}));
vi.mock("@/components/integrations/Bitrix24ApiTester", () => ({
  Bitrix24ApiTester: () => <div>B24 tester</div>,
}));
vi.mock("@/components/integrations/MCPServerManager", () => ({
  MCPServerManager: () => <div>mcp</div>,
}));

function Sonda() {
  const { pathname } = useLocation();
  return <p data-testid="rota">{pathname}</p>;
}

describe("Portas de entrada de /settings/slack e /search (etapa 285)", () => {
  it("a aba Conexões das Configurações leva à configuração do Slack", async () => {
    const user = userEvent.setup();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/settings"]}>
        <Routes>
          <Route
            path="/settings"
            element={
              <>
                <SettingsPage />
                <Sonda />
              </>
            }
          />
          <Route path="/settings/slack" element={<Sonda />} />
        </Routes>
      </MemoryRouter>
      </QueryClientProvider>,
    );
    await user.click(await screen.findByRole("tab", { name: /conexões/i }));
    await user.click(
      await screen.findByRole("button", { name: /abrir configuração do slack/i }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("rota")).toHaveTextContent("/settings/slack"),
    );
  });

  it("o CommandPalette tem a Busca avançada apontando para /search", () => {
    const fonte = readFileSync(
      resolve(process.cwd(), "src/components/shared/CommandPalette.tsx"),
      "utf-8",
    );
    const destino = fonte.match(/name: 'Busca avançada'[^}]*href: '\/search'/);
    expect(destino).not.toBeNull();
    // o ícone precisa vir do lucide, senão `Search` resolve para o global do DOM
    expect(fonte).toMatch(/ServerCog,\s*Search,/);
  });
});
