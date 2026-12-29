/**
 * ConfiguraÃ§Ãµes, Dados & Armazenamento e templates de automaÃ§Ã£o nÃ£o mostram nÃºmero,
 * plano ou tabela inventados.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { toast } from 'sonner';

const estado = vi.hoisted(() => ({
  renomeado: [] as string[],
  falhaContagem: '',
  semLinhaDoWorkspace: false,
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/agentService', () => ({ getWorkspaceId: async () => 'ws-1' }));
vi.mock('@/services/settingsService', () => ({
  // A RLS de `workspaces` sÃ³ entrega a linha ao dono: para os demais vem `null`.
  getWorkspace: async () =>
    estado.semLinhaDoWorkspace ? null : { id: 'ws-1', name: 'Promo', plan: 'free' },
  renameWorkspace: async (_id: string, nome: string) => {
    estado.renomeado.push(nome);
  },
}));
vi.mock('@/services/billingService', () => ({
  getUsoDiario: async () => ({
    objeto: 'x',
    disponibilidade: 'ok',
    linhas: [{ usage_date: '2026-12-01', total_tokens: 1200, total_cost_usd: 0 }],
  }),
}));
vi.mock('@/lib/notifications/preferencias', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  carregarNotificacoes: async () => ({}),
}));
vi.mock('@/lib/supabaseExtended', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  fromTable: (tabela: string) => ({
    select: async () =>
      tabela === estado.falhaContagem
        ? { count: null, error: { message: 'falhou' } }
        : { count: 2, error: null },
  }),
}));

import SettingsPage from '@/pages/SettingsPage';
import { getDataStorageStats } from '@/services/dataStorageService';
import { BUILTIN_TEMPLATES } from '@/services/automationTemplateService';

beforeEach(() => {
  estado.renomeado = [];
  estado.falhaContagem = '';
  estado.semLinhaDoWorkspace = false;
});

describe('ConfiguraÃ§Ãµes', () => {
  const montar = () =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <SettingsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

  it('mostra o plano e o consumo do workspace, sem score nem latÃªncia fixos', async () => {
    montar();
    expect(await screen.findByDisplayValue('Plano Free')).toBeInTheDocument();
    expect(await screen.findByText('1.200')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Enterprise|92%|14ms|210ms|4\.2M|1\.2GB/);
  });

  it('o nome da organizaÃ§Ã£o Ã© gravado no workspace', async () => {
    const user = userEvent.setup();
    montar();
    const campo = await screen.findByLabelText('Nome da OrganizaÃ§Ã£o');
    await waitFor(() => expect(campo).toHaveValue('Promo'));
    await user.clear(campo);
    await user.type(campo, 'Promo Brindes');
    await user.click(screen.getByRole('button', { name: /aplicar configuraÃ§Ãµes/i }));
    await waitFor(() => expect(estado.renomeado).toEqual(['Promo Brindes']));
  });

  it('quem nÃ£o Ã© dono vÃª o consumo, aplica preferÃªncias e nÃ£o renomeia', async () => {
    estado.semLinhaDoWorkspace = true;
    const user = userEvent.setup();
    montar();
    expect(await screen.findByText('1.200')).toBeInTheDocument();
    expect(screen.getByLabelText('Nome da OrganizaÃ§Ã£o')).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /aplicar configuraÃ§Ãµes/i }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('ConfiguraÃ§Ãµes aplicadas'));
    expect(estado.renomeado).toEqual([]);
  });
});

describe('Dados & Armazenamento', () => {
  it('contagem que falha vira null, nÃ£o zero, e o total nÃ£o Ã© somado pela metade', async () => {
    estado.falhaContagem = 'agent_traces';
    const stats = await getDataStorageStats();
    expect(stats.traces).toBeNull();
    expect(stats.total).toBeNull();
    expect(stats.agents).toBe(2);
  });
});

describe('templates de automaÃ§Ã£o', () => {
  it('config.table sÃ³ cita tabela que existe no schema', () => {
    const tipos = readFileSync(
      resolve(process.cwd(), 'src/integrations/supabase/types.ts'),
      'utf-8',
    );
    // As receitas do ERP apontam tabelas de fora: o unico que roda aqui e o de agentes.
    const tabelas = BUILTIN_TEMPLATES.flatMap((t) => t.steps)
      .map((s) => s.config.table)
      .filter((t): t is string => typeof t === 'string');
    const existentes = tabelas.filter((t) => tipos.includes(`      ${t}: {`));
    expect(existentes).toEqual(['agents']);
  });
});
