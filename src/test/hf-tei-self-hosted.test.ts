/**
 * Guard: o bloco "Self-Hosted (TEI)" da aba HuggingFace lê os comandos da config central.
 *
 * O estado anterior, medido em 17/12/2026: `HuggingFaceTab.tsx` trazia UM `docker run`
 * escrito à mão (`ghcr.io/huggingface/tei:latest`, porta 8080, `--model-id
 * BAAI/bge-reranker-v2-m3`) enquanto o texto ao lado pedia para configurar DUAS env vars
 * (`HF_TEI_ENDPOINT` e `HF_TEI_RERANK_ENDPOINT`). Quem seguisse a instrução subia só um
 * contêiner, com o reranker na porta do endpoint de embeddings, e não tinha o que apontar
 * em `HF_TEI_RERANK_ENDPOINT`.
 *
 * `src/config/huggingface.ts` já tinha o par correto em `TEI_DOCKER_COMMANDS` e era
 * inalcançável a partir de `src/main.tsx` (baseline de alcançabilidade: 31 → 30).
 *
 * Este guard trava os dois jeitos de perder a ligação em silêncio: a tela voltar a
 * escrever o comando à mão, e a config deixar de cobrir os dois endpoints.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HF_MODELS_RAG, TEI_DOCKER_COMMANDS } from '@/config/huggingface';

const RAIZ = resolve(__dirname, '../..');
const TAB = readFileSync(resolve(RAIZ, 'src/components/settings/HuggingFaceTab.tsx'), 'utf8');

describe('TEI self-hosted — a aba lê a config central', () => {
  it('a aba importa TEI_DOCKER_COMMANDS de @/config/huggingface', () => {
    expect(TAB).toMatch(
      /import\s*\{[^}]*TEI_DOCKER_COMMANDS[^}]*\}\s*from\s*'@\/config\/huggingface'/,
    );
  });

  it('a aba não escreve mais nenhum comando à mão', () => {
    expect(TAB).not.toMatch(/ghcr\.io/);
    expect(TAB).not.toMatch(/--model-id/);
    expect(TAB).not.toMatch(/-p \d+:\d+/);
  });

  it('os dois endpoints do TEI aparecem, um por comando', () => {
    expect(TAB).toContain('HF_TEI_ENDPOINT');
    expect(TAB).toContain('HF_TEI_RERANK_ENDPOINT');
    expect(TAB).toContain('TEI_DOCKER_COMMANDS.embeddings');
    expect(TAB).toContain('TEI_DOCKER_COMMANDS.reranker');
  });

  it('a config cobre embeddings e reranker em portas distintas, com o modelo de cada um', () => {
    expect(TEI_DOCKER_COMMANDS.embeddings).toContain(HF_MODELS_RAG.embeddings.id);
    expect(TEI_DOCKER_COMMANDS.reranker).toContain(HF_MODELS_RAG.reranker.id);
    const porta = (cmd: string) => cmd.match(/-p\s+(\d+):/)?.[1];
    expect(porta(TEI_DOCKER_COMMANDS.embeddings)).toBeTruthy();
    expect(porta(TEI_DOCKER_COMMANDS.reranker)).toBeTruthy();
    expect(porta(TEI_DOCKER_COMMANDS.embeddings)).not.toBe(porta(TEI_DOCKER_COMMANDS.reranker));
  });
});
