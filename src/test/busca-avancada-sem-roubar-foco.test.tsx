/**
 * A aba "Busca Avançada" do Super Cérebro é ativada só por navegar com as setas
 * (Radix Tabs, ativação automática). Se o painel puxa o foco para o campo ao
 * montar, quem usa teclado não consegue passar para a aba seguinte.
 */
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { AdvancedSearchPanel } from '@/components/super-cerebro/notebook/AdvancedSearchPanel';

vi.mock('@/integrations/supabase/externalClient', () => ({ supabaseExternal: {} }));
vi.mock('@/hooks/useCurrentWorkspace', () => ({
  useCurrentWorkspace: () => ({ workspaceId: null }),
}));

describe('AdvancedSearchPanel — foco ao montar', () => {
  it('não tira o foco de quem está navegando pelas abas', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AdvancedSearchPanel />
      </QueryClientProvider>,
    );
    expect(screen.getByPlaceholderText(/^Ex: tag:comercial/)).not.toHaveFocus();
  });
});
