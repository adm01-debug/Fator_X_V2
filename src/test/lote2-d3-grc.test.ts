/**
 * GRC: indicadores contados sobre o cadastro inteiro (as RPCs de resumo divergem do cadastro),
 * ordem por peso de risco e documento de fornecedor com o inquilino do fornecedor.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Linha = Record<string, unknown>;
const { tabelas, inserts, ranges } = vi.hoisted(() => ({
  tabelas: {} as Record<string, Record<string, unknown>[]>,
  inserts: [] as Array<{ tabela: string; linha: Record<string, unknown> }>,
  ranges: [] as Array<[number, number]>,
}));

vi.mock('@/integrations/supabase/externalClient', () => {
  const builder = (tabela: string) => {
    let inserida: Linha | null = null;
    const b: Record<string, unknown> = {};
    for (const metodo of ['select', 'eq', 'order']) b[metodo] = () => b;
    b.range = async (de: number, ate: number) => {
      ranges.push([de, ate]);
      return { data: (tabelas[tabela] ?? []).slice(de, ate + 1), error: null };
    };
    b.maybeSingle = async () => ({ data: tabelas[tabela]?.[0] ?? null, error: null });
    b.insert = (linha: Linha) => {
      inserida = linha;
      inserts.push({ tabela, linha });
      return b;
    };
    b.single = async () => ({ data: inserida, error: null });
    return b;
  };
  return { supabaseExternal: { from: builder } };
});
vi.mock('@/lib/inquilino', () => ({
  carimboDoInquilino: async (ws?: string | null) => ({ workspace_id: ws ?? 'ws-ativo', user_id: 'u1' }),
}));

import { getVendorSummary, listVendors, uploadVendorDocument } from '@/services/vendorRiskService';
import { getSecretsSummary, refreshSecretsStatus } from '@/services/secretsRotationService';
import { getSnapshotComponents, getSnapshotVulnerabilities } from '@/services/sbomService';

const DIA = 86_400_000;
const emDias = (dias: number) => new Date(Date.now() + dias * DIA).toISOString();

const fornecedor = (campos: Linha = {}): Linha => ({
  id: 'v', name: 'F', status: 'active', criticality: 'medium', vendor_type: 'saas',
  dpa_signed: false, dpa_expires_at: null, soc2_valid_until: null, iso27001_valid_until: null,
  next_review_due: null, workspace_id: 'ws-do-fornecedor', ...campos,
});

beforeEach(() => {
  for (const tabela of Object.keys(tabelas)) delete tabelas[tabela];
  inserts.length = 0;
  ranges.length = 0;
});

describe('fornecedores', () => {
  it('documento nasce no workspace do fornecedor, com quem registrou', async () => {
    tabelas.vendors = [fornecedor()];
    await uploadVendorDocument({ vendorId: 'v', docType: 'dpa', title: 'DPA 2026' });
    expect(inserts).toEqual([
      {
        tabela: 'vendor_documents',
        linha: expect.objectContaining({
          workspace_id: 'ws-do-fornecedor', user_id: 'u1', uploaded_by: 'u1', vendor_id: 'v',
        }),
      },
    ]);
  });

  it('lista o cadastro inteiro, do mais crítico para o menos', async () => {
    const niveis = ['low', 'medium', 'high', 'critical'];
    tabelas.vendors = Array.from({ length: 120 }, (_, i) => fornecedor({ criticality: niveis[i % 4] }));

    const lista = await listVendors('ws');

    expect(lista).toHaveLength(120);
    expect([...new Set(lista.map((v) => v.criticality))]).toEqual(['critical', 'high', 'medium', 'low']);
    expect(ranges).toEqual([[0, 49], [50, 99], [100, 149]]);
  });

  it('os cinco cartões saem do cadastro', async () => {
    tabelas.vendors = [
      fornecedor({ criticality: 'critical', dpa_signed: true, dpa_expires_at: emDias(10) }),
      fornecedor({ dpa_signed: true, dpa_expires_at: emDias(-1), next_review_due: emDias(-5) }),
      fornecedor({ status: 'suspended', iso27001_valid_until: emDias(-3) }),
      fornecedor({ status: 'offboarded', criticality: 'critical', dpa_signed: true, dpa_expires_at: emDias(-9), next_review_due: emDias(-9) }),
    ];
    await expect(getVendorSummary('ws')).resolves.toMatchObject({
      total: 4, active: 2, critical: 1, dpa_expiring: 1, dpa_expired: 1, certs_expired: 1, overdue_reviews: 1,
      by_type: { saas: 3 },
    });
  });
});

describe('segredos', () => {
  beforeEach(() => {
    tabelas.managed_secrets = [
      { category: 'api_key', status: 'overdue', next_rotation_due: emDias(-2) },
      { category: 'api_key', status: 'pending_rotation', next_rotation_due: emDias(3) },
      { category: 'db_password', status: 'active', next_rotation_due: emDias(60) },
      { category: 'ssh_key', status: 'retired', next_rotation_due: emDias(-90) },
    ];
  });

  it('conta vencido, a vencer, ativo e aposentado', async () => {
    await expect(getSecretsSummary('ws')).resolves.toEqual({
      total: 4, active: 1, pending: 1, overdue: 1, retired: 1,
      by_category: { api_key: 2, db_password: 1 },
    });
  });

  it('o botão Atualizar status anuncia os mesmos números dos cartões', async () => {
    await expect(refreshSecretsStatus('ws')).resolves.toEqual({ marked_overdue: 1, marked_pending: 1 });
  });
});

describe('SBOM', () => {
  it('mostra o inventário inteiro do snapshot', async () => {
    tabelas.sbom_components = Array.from({ length: 142 }, (_, i) => ({ id: `c${i}` }));
    await expect(getSnapshotComponents('snap')).resolves.toHaveLength(142);
  });

  it('ordena vulnerabilidade por gravidade, não pelo alfabeto', async () => {
    tabelas.vulnerability_findings = ['low', 'medium', 'critical', 'high'].map((severity, i) => ({
      id: `f${i}`, severity,
    }));
    const achados = await getSnapshotVulnerabilities('snap');
    expect(achados.map((a) => a.severity)).toEqual(['critical', 'high', 'medium', 'low']);
  });
});
