import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 164 do `docs/qa/04-PLANO.md` (achado SRV-DEAD-01, parte 2).
 *
 * `listAgentCards` filtrava por `.eq('status', 'active')`. `'active'` não existe no
 * vocabulário de status de agente deste repositório — `AgentLifecycleStage` é
 * `draft | configured | testing | staging | review | production | monitoring |
 * deprecated | archived`. A consulta devolvia sempre vazio, e `A2ARegistry` só
 * tratava `isLoading`: a tela "Registro Global A2A" mostrava `0 Agentes Ativos`
 * tanto quando não havia agente quanto quando a consulta quebrava.
 *
 * `docs/qa/06-REVALIDACAO.md` marcou este achado como já corrigido na `main`. A
 * troca de tabela (`agent_configs` → `agents`) foi feita mesmo; o filtro de status
 * NÃO. Medido em 02/12: `select status, count(*) from agents` devolve só
 * `draft: 1`, e não existe constraint de status na tabela de produção — a
 * `chk_agents_status` da migration `20260724000012` não está aplicada.
 */
const listAgentCards = vi.fn();
vi.mock('@/services/agentCardService', () => ({
  listAgentCards: () => listAgentCards(),
}));

const { A2ARegistry } = await import('@/components/agents/A2ARegistry');

function montar() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <A2ARegistry />
    </QueryClientProvider>,
  );
}

// Card com todos os campos que o componente desreferencia — sem eles o render
// lança e o teste falharia por motivo errado.
const CARD = {
  humanReadableId: 'agente-de-contratos',
  name: 'Agente de Contratos',
  description: 'Lê contratos',
  agentVersion: '1.0.0',
  capabilities: { streaming: false, mcpVersion: null },
  authentication: { schemes: ['bearer'] },
  skills: [{ id: 'ler', name: 'Ler contrato' }],
};

describe('A2ARegistry — erro e vazio deixam de parecer "0 agentes"', () => {
  beforeEach(() => listAgentCards.mockReset());

  it('mostra o erro da consulta, com botão de tentar de novo', async () => {
    listAgentCards.mockRejectedValue(new Error('relation "agent_configs" does not exist'));
    montar();
    expect(await screen.findByText(/O registro A2A não respondeu/i)).toBeTruthy();
    expect(screen.getByText(/agent_configs/)).toBeTruthy();
    const botao = screen.getByRole('button', { name: /Tentar de novo/i });
    listAgentCards.mockResolvedValue([CARD]);
    await userEvent.click(botao);
    await waitFor(() => expect(screen.getByText('Agente de Contratos')).toBeTruthy());
  });

  it('lista vazia diz que é vazia, e explica qual status aparece', async () => {
    listAgentCards.mockResolvedValue([]);
    montar();
    expect(await screen.findByText(/Nenhum agente publicado para descoberta/i)).toBeTruthy();
    expect(screen.getByText(/testing/)).toBeTruthy();
    expect(screen.getByText(/production/)).toBeTruthy();
  });

  it('com agente, lista o agente', async () => {
    listAgentCards.mockResolvedValue([CARD]);
    montar();
    expect(await screen.findByText('Agente de Contratos')).toBeTruthy();
    expect(screen.queryByText(/Nenhum agente publicado/i)).toBeNull();
  });
});

describe('listAgentCards — vocabulário de status', () => {
  const fonte = readFileSync(resolve(process.cwd(), 'src/services/agentCardService.ts'), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');

  it('não filtra mais por um status que não existe', () => {
    expect(fonte, "o filtro por status 'active' voltou").not.toMatch(
      /\.eq\(\s*'status'\s*,\s*'active'\s*\)/,
    );
  });

  it('filtra pelos status descobríveis, e a decisão está versionada', () => {
    expect(fonte).toMatch(/STATUS_DESCOBRIVEIS\s*=\s*\['testing',\s*'staging',\s*'production'\]/);
    expect(fonte).toMatch(/\.in\(\s*'status',\s*STATUS_DESCOBRIVEIS/);
  });

  it('os status escolhidos são do vocabulário de ciclo de vida do agente', async () => {
    // Trava a divergência: se alguém mudar AgentLifecycleStage, isto falha em vez
    // de a tela voltar a listar zero em silêncio.
    const tipos = readFileSync(resolve(process.cwd(), 'src/types/agentTypes.ts'), 'utf-8');
    const bloco = tipos.match(/export type AgentLifecycleStage =([\s\S]*?);/)?.[1] ?? '';
    const validos = [...bloco.matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
    expect(validos).toContain('testing');
    expect(validos).toContain('production');
    expect(validos, "'active' voltou ao vocabulário de ciclo de vida").not.toContain('active');
  });
});
