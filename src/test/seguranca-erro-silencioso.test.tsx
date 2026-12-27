/** Falha na leitura de segurança precisa aparecer, não virar zero nem "Sem logs". */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { getSharedSupabaseMock } from './utils/supabaseMock';
import { RateLimitingPanel } from '@/components/security/RateLimitingPanel';

vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('seg-silencioso').client };
});

vi.mock('@/integrations/supabase/client', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabase: m.getSharedSupabaseMock('seg-silencioso-auth').client };
});

const ext = getSharedSupabaseMock('seg-silencioso');

beforeEach(() => ext.reset());

describe('RateLimitingPanel', () => {
  it('mostra erro quando a consulta falha, sem contadores zerados', async () => {
    ext.setTableResult('audit_log_v2', { data: null, error: { message: 'permission denied' } });
    render(<RateLimitingPanel />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('/min', { exact: false })).not.toBeInTheDocument();
  });

  it('mostra só o que a trilha mede, sem limite nem contador inventado', async () => {
    ext.setTableResult('audit_log_v2', { data: null, count: 4, error: null });
    render(<RateLimitingPanel />);
    expect(await screen.findByText('Ações registradas')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    for (const inventado of ['LLM Calls', 'File Uploads', 'Blocked']) {
      expect(screen.queryByText(inventado)).not.toBeInTheDocument();
    }
  });
});
