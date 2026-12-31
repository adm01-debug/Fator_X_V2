import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import PostmortemsPage from "@/pages/PostmortemsPage";

const PM = {
  id: "pm-1",
  title: "Queda do gateway",
  incident_source: "manual",
  severity: "SEV2",
  status: "draft",
  summary: "resumo",
  root_cause: "",
  lessons_learned: "",
  published_at: null,
  created_at: "2026-12-01T10:00:00.000Z",
};

vi.mock("@/hooks/use-data", () => ({
  useWorkspaceId: () => ({ data: "ws-1" }),
}));

vi.mock("@/services/postmortemService", () => ({
  listPostmortems: () => Promise.resolve([PM]),
  listActionItems: () => Promise.resolve([]),
  listRecentIncidentRuns: () => Promise.resolve([]),
  listRecentGameDays: () => Promise.resolve([]),
  createManualPostmortem: vi.fn(),
  updatePostmortem: vi.fn(),
  generateFromIncident: vi.fn(),
  generateFromGameday: vi.fn(),
}));

function botaoEditar() {
  return screen
    .getAllByRole("button", { name: /editar/i })
    .find((el) => el.tagName === "BUTTON")!;
}

function Sonda() {
  const { pathname } = useLocation();
  return <p data-testid="rota">{pathname}</p>;
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
    <MemoryRouter initialEntries={["/observability/postmortems"]}>
      <Routes>
        <Route path="/observability/postmortems" element={<PostmortemsPage />} />
        <Route path="/observability/postmortems/:id" element={<><PostmortemsPage /><Sonda /></>} />
      </Routes>
    </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("PostmortemsPage — porta de entrada do editor (etapa 282)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("o botão Editar leva para o editor daquele postmortem", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Queda do gateway");
    const editar = botaoEditar();
    await user.click(editar);
    await waitFor(() => {
      expect(screen.getByTestId("rota")).toHaveTextContent(
        "/observability/postmortems/pm-1",
      );
    });
  });

  it("clicar no Editar não abre o painel inline da linha (stopPropagation)", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Queda do gateway");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(botaoEditar());
    await waitFor(() =>
      expect(screen.getByTestId("rota")).toHaveTextContent(
        "/observability/postmortems/pm-1",
      ),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
