import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 134 do `docs/qa/04-PLANO.md` (achado UI-MOCK-01).
 *
 * `MemoryModule` mostrava, por camada de memória, `{hitChance}% Prob. Hit` com
 * barra proporcional. O número era `(Math.random() * 80 + 20)` calculado DENTRO do
 * `.map()`, no corpo do componente: era sorteado a cada render, então digitar uma
 * letra no campo de teste mudava todos os percentuais de todas as camadas. O
 * subtítulo afirmava que a simulação "estima a probabilidade de hit" — não havia
 * estimativa, havia sorteio. Isso está no fluxo de configuração de agente.
 */
// Parte do agente de verdade (DEFAULT_AGENT) para o módulo renderizar inteiro —
// ele lê config aninhada (`memory_short_term_config.max_messages` e outras).
vi.mock('@/stores/agentBuilderStore', async () => {
  const { DEFAULT_AGENT } = await import('@/data/agentBuilderData');
  const agente = {
    ...DEFAULT_AGENT,
    memory_short_term: true,
    memory_episodic: false,
    memory_semantic: true,
    memory_procedural: false,
    memory_profile: false,
    memory_shared: false,
  };
  return {
    useAgentBuilderStore: (seletor: (estado: unknown) => unknown) =>
      seletor({ agent: agente, updateAgent: () => {} }),
  };
});

const { MemoryModule } = await import('@/components/agent-builder/modules/MemoryModule');

function lerFonte(): string {
  return readFileSync(
    resolve(process.cwd(), 'src/components/agent-builder/modules/MemoryModule.tsx'),
    'utf-8',
  );
}

describe('MemoryModule — nenhum número sorteado na tela', () => {
  it('o arquivo não tem mais Math.random nem "Prob. Hit"', () => {
    const src = lerFonte()
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
      .replace(/\/\/[^\n]*/g, '');
    expect(src, 'Math.random voltou ao módulo de memória').not.toMatch(/Math\.random/);
    expect(src, 'o percentual sorteado voltou').not.toMatch(/Prob\. Hit/);
    expect(src, 'o campo de teste sem efeito voltou').not.toMatch(/testSimInput/);
    expect(src, 'a frase que afirmava estimativa voltou').not.toMatch(/estima a probabilidade/);
  });

  it('mostra Ativa/Desativada conforme a configuração salva, e nada de percentual', () => {
    render(<MemoryModule />);
    // A palavra "Ativa" aparece em outros rótulos do módulo, então a conferência é
    // dentro da seção desta etapa.
    const titulo = screen.getByText('Camadas de memória ligadas');
    const secao = titulo.closest('section');
    expect(secao, 'seção das camadas não encontrada').toBeTruthy();
    const dentro = within(secao as HTMLElement);
    // 6 camadas: 2 ligadas na configuração acima, 4 desligadas.
    expect(dentro.getAllByText('Ativa')).toHaveLength(2);
    expect(dentro.getAllByText('Desativada')).toHaveLength(4);
    expect(dentro.queryByText(/Prob\. Hit/)).toBeNull();
    expect(dentro.queryByText(/%/)).toBeNull();
    // e o campo que alimentava o sorteio não existe mais
    expect(dentro.queryByPlaceholderText(/simular o que o agente lembraria/i)).toBeNull();
  });

  it('a mesma configuração renderiza o mesmo texto duas vezes (não sorteia)', () => {
    const primeiro = render(<MemoryModule />).container.textContent;
    const segundo = render(<MemoryModule />).container.textContent;
    // Antes, dois renders davam percentuais diferentes para a mesma configuração.
    expect(segundo).toBe(primeiro);
  });
});
