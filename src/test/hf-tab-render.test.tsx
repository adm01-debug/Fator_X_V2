/**
 * Prova de execução: a aba HuggingFace renderiza os DOIS comandos do TEI, vindos da
 * config central, com um endpoint e um modelo em cada.
 *
 * O guard irmão (`hf-tei-self-hosted.test.ts`) olha a fonte; este monta o componente de
 * verdade e lê o DOM, porque "o import existe" não prova que o usuário vê o comando.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HuggingFaceTab } from '@/components/settings/HuggingFaceTab';
import { HF_CONFIG_DEFAULTS } from '@/services/hfConfigService';
import { TEI_DOCKER_COMMANDS } from '@/config/huggingface';

vi.mock('@/hooks/use-data', () => ({ useWorkspaceId: () => ({ data: 'ws-1' }) }));
vi.mock('@/hooks/useRBAC', () => ({ useRBAC: () => ({ isAdmin: true }) }));
vi.mock('@/hooks/useHfConfig', () => ({
  useHfConfig: () => ({ data: HF_CONFIG_DEFAULTS, isLoading: false, isError: false }),
  useSaveHfConfig: () => ({ mutate: vi.fn(), isPending: false }),
}));

describe('HuggingFaceTab — bloco Self-Hosted (TEI)', () => {
  it('mostra os dois comandos da config, um por endpoint', () => {
    render(<HuggingFaceTab />);

    expect(screen.getByText(TEI_DOCKER_COMMANDS.embeddings)).toBeInTheDocument();
    expect(screen.getByText(TEI_DOCKER_COMMANDS.reranker)).toBeInTheDocument();

    expect(screen.getByText(/HF_TEI_ENDPOINT/)).toBeInTheDocument();
    expect(screen.getByText(/HF_TEI_RERANK_ENDPOINT/)).toBeInTheDocument();
  });

  it('cada comando aparece com o modelo e a porta do seu endpoint', () => {
    render(<HuggingFaceTab />);

    const emb = screen.getByText(TEI_DOCKER_COMMANDS.embeddings).textContent ?? '';
    const rer = screen.getByText(TEI_DOCKER_COMMANDS.reranker).textContent ?? '';

    expect(emb).toContain('BAAI/bge-m3');
    expect(rer).toContain('BAAI/bge-reranker-v2-m3');
    expect(emb).toContain('-p 8080:80');
    expect(rer).toContain('-p 8081:80');
  });

  it('nao sobrou nenhum comando escrito a mao na tela', () => {
    const { container } = render(<HuggingFaceTab />);
    expect(container.textContent).not.toContain('ghcr.io/huggingface/tei:latest');
  });
});
