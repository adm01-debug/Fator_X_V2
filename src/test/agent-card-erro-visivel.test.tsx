import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapas 165 e 166 do `docs/qa/04-PLANO.md` (achado SRV-DEAD-01, partes 3 e 4).
 *
 * `docs/qa/06-REVALIDACAO.md` marca as duas como já corrigidas na `main`. Medido:
 * a **165 está** (saveAgentCard lê `agents.config`, mescla e grava; getAgentCard lê
 * `config.agent_card` e distingue PGRST116). A **166 não estava**: o componente
 * ainda tinha `catch { generated = null; }` — sem variável, sem log — que engolia a
 * falha de geração. O `catch` externo com o toast NUNCA era alcançado, porque o
 * interno já capturava. O diálogo "Agent Card" abria vazio, sem mensagem, em três
 * pontos de entrada.
 */
const getAgentCard = vi.fn();
const generateAndSaveAgentCard = vi.fn();
vi.mock('@/services/agentCardService', () => ({
  getAgentCard: (id: string) => getAgentCard(id),
  generateAndSaveAgentCard: (id: string) => generateAndSaveAgentCard(id),
}));

const toastError = vi.fn();
vi.mock('sonner', () => ({
  toast: { error: (m: string) => toastError(m), success: (m: string) => m },
}));

const { AgentCardViewer } = await import('@/components/agents/AgentCardViewer');

const CARD = {
  humanReadableId: 'agente-x',
  name: 'Agente X',
  skills: [{ id: 's', name: 'Skill' }],
  capabilities: { streaming: true, a2aVersion: '1.0' },
};

async function abrir() {
  render(<AgentCardViewer agentId="ag-1" agentName="Agente X" />);
  await userEvent.click(screen.getByRole('button', { name: /Agent Card/i }));
}

describe('AgentCardViewer — a falha deixa de virar diálogo vazio', () => {
  beforeEach(() => {
    getAgentCard.mockReset();
    generateAndSaveAgentCard.mockReset();
    toastError.mockReset();
  });

  it('mostra o motivo da falha no diálogo, não só um toast que desaparece', async () => {
    getAgentCard.mockResolvedValue(null);
    generateAndSaveAgentCard.mockRejectedValue(new Error('Agent not found: no rows'));
    await abrir();
    expect(await screen.findByText(/Não foi possível montar o Agent Card/i)).toBeTruthy();
    expect(screen.getByText(/Agent not found: no rows/)).toBeTruthy();
    // O toast continua — o que muda é que agora ele é ALCANÇADO.
    expect(toastError).toHaveBeenCalledWith('Erro ao gerar Agent Card');
  });

  it('o erro de leitura do cache também aparece (antes era engolido na geração)', async () => {
    getAgentCard.mockRejectedValue(new Error('permission denied for table agents'));
    await abrir();
    expect(await screen.findByText(/permission denied for table agents/)).toBeTruthy();
    expect(generateAndSaveAgentCard).not.toHaveBeenCalled();
  });

  it('o botão de tentar de novo refaz a busca', async () => {
    getAgentCard.mockRejectedValueOnce(new Error('timeout'));
    await abrir();
    const botao = await screen.findByRole('button', { name: /Tentar de novo/i });
    getAgentCard.mockResolvedValue(CARD);
    await userEvent.click(botao);
    expect(await screen.findByText(/"agente-x"/)).toBeTruthy();
  });

  it('com cache, usa o cache e não gera de novo', async () => {
    getAgentCard.mockResolvedValue(CARD);
    await abrir();
    expect(await screen.findByText(/"agente-x"/)).toBeTruthy();
    expect(generateAndSaveAgentCard).not.toHaveBeenCalled();
  });

  it('sem cache, gera e mostra', async () => {
    getAgentCard.mockResolvedValue(null);
    generateAndSaveAgentCard.mockResolvedValue(CARD);
    await abrir();
    expect(await screen.findByText(/"agente-x"/)).toBeTruthy();
    expect(generateAndSaveAgentCard).toHaveBeenCalledWith('ag-1');
  });

  it('o catch que engolia a falha não voltou', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/components/agents/AgentCardViewer.tsx'),
      'utf-8',
    )
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    expect(src, 'catch sem corpo voltou ao componente').not.toMatch(/catch\s*\{\s*generated\s*=/);
    expect(src, 'catch vazio voltou ao componente').not.toMatch(/catch\s*\{\s*\}/);
  });
});

describe('agentCardService — etapa 165 segue corrigida (regressão)', () => {
  const fonte = readFileSync(resolve(process.cwd(), 'src/services/agentCardService.ts'), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');

  it('a tabela que nunca existiu não voltou', () => {
    expect(fonte, 'agent_configs voltou ao service').not.toMatch(/agent_configs/);
  });

  it('saveAgentCard mescla o config em vez de substituir', () => {
    // Substituir apagaria `system_prompt` e `budget_kill_switch` de todo agente
    // com card gerado — perda de dado silenciosa, e irreversível sem backup.
    const bloco = fonte.slice(
      fonte.indexOf('export async function saveAgentCard'),
      fonte.indexOf('export async function getAgentCard'),
    );
    expect(bloco, 'saveAgentCard não encontrado').toBeTruthy();
    expect(bloco, 'saveAgentCard voltou a gravar sem ler o config atual').toMatch(
      /\.select\('config'\)/,
    );
    expect(bloco, 'o merge do config saiu de saveAgentCard').toMatch(/\.\.\.config/);
  });

  it('getAgentCard distingue "não encontrado" de erro', () => {
    const bloco = fonte.slice(
      fonte.indexOf('export async function getAgentCard'),
      fonte.indexOf('export async function generateAndSaveAgentCard'),
    );
    expect(bloco).toMatch(/PGRST116/);
    expect(bloco, 'getAgentCard voltou a engolir erro de verdade').toMatch(/throw new Error/);
  });
});
