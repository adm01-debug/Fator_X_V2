import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import GameDaysPage from "@/pages/GameDaysPage";

const GD = {
  id: "gd-1",
  workspace_id: "ws-1",
  title: "Simulado de queda",
  description: "",
  scenario: "provider_outage",
  status: "scheduled" as const,
  scheduled_at: "2026-12-10T14:00:00.000Z",
  runbook_section: "",
  created_at: "2026-12-01T10:00:00.000Z",
};

let statusAtual: "scheduled" | "running" = "scheduled";

const startGameDay = vi.fn(async (_id: string, _injectChaos: boolean) => {
  statusAtual = "running";
});
const listGameDays = vi.fn(async () => [{ ...GD, status: statusAtual }]);

vi.mock("@/hooks/use-data", () => ({
  useWorkspaceId: () => ({ data: "ws-1" }),
}));

vi.mock("@/services/gameDayService", () => ({
  listGameDays: () => listGameDays(),
  createGameDay: vi.fn(),
  startGameDay: (id: string, b: boolean) => startGameDay(id, b),
  completeGameDay: vi.fn(),
}));

function Sonda() {
  const { pathname } = useLocation();
  return <p data-testid="rota">{pathname}</p>;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/observability/game-days"]}>
      <Routes>
        <Route path="/observability/game-days" element={<GameDaysPage />} />
        <Route
          path="/observability/game-days/:id/live"
          element={
            <>
              <GameDaysPage />
              <Sonda />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("GameDaysPage — porta de entrada do painel ao vivo (etapa 283)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    statusAtual = "scheduled";
  });

  it("Iniciar leva o operador para o painel ao vivo depois de mudar o status", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /iniciar/i }));
    await waitFor(() =>
      expect(screen.getByTestId("rota")).toHaveTextContent(
        "/observability/game-days/gd-1/live",
      ),
    );
    expect(startGameDay).toHaveBeenCalledWith("gd-1", false);
  });

  it("game day em andamento oferece Acompanhar ao vivo", async () => {
    statusAtual = "running";
    const user = userEvent.setup();
    renderPage();
    const btn = await screen.findByRole("button", { name: /acompanhar ao vivo/i });
    await user.click(btn);
    await waitFor(() =>
      expect(screen.getByTestId("rota")).toHaveTextContent(
        "/observability/game-days/gd-1/live",
      ),
    );
    expect(startGameDay).not.toHaveBeenCalled();
  });
});
