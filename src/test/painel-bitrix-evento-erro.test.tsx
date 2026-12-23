import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const listRecentBitrix24Events = vi.fn();

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/services/bitrix24WebhookService", () => ({
  BITRIX24_EVENT_TYPES: [{ id: "ONCRMDEALADD", label: "Negócio criado" }],
  listRecentBitrix24Events: () => listRecentBitrix24Events(),
  listBitrix24Routes: () => Promise.resolve([]),
  getBitrix24WebhookUrl: () => "https://exemplo/webhook",
  upsertBitrix24Route: vi.fn(),
  toggleBitrix24Route: vi.fn(),
}));
vi.mock("@/lib/agentService", () => ({ listAgents: () => Promise.resolve([]) }));

import { Bitrix24WebhookPanel } from "@/components/integrations/Bitrix24WebhookPanel";

function renderPanel() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <Bitrix24WebhookPanel />
    </QueryClientProvider>,
  );
}

describe("Bitrix24WebhookPanel — histórico de eventos indisponível", () => {
  it("diz que não conseguiu ler, em vez de anunciar zero eventos", async () => {
    // Produção: `bitrix24_webhook_events` não existe no banco e a consulta falha.
    listRecentBitrix24Events.mockRejectedValue(
      new Error('relation "public.bitrix24_webhook_events" does not exist'),
    );
    renderPanel();

    expect(
      await screen.findByText(/não foi possível ler o histórico de eventos/i),
    ).toBeTruthy();
    // O contador não pode afirmar "0" quando a leitura falhou.
    expect(screen.getByText(/eventos recebidos \(—\)/i)).toBeTruthy();
    expect(screen.queryByText(/eventos recebidos \(0\)/i)).toBeNull();
  });
});
