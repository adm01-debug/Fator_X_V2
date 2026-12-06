/**
 * EmbeddingCoverageCard — a tela não pode afirmar um agendamento que não existe.
 *
 * Etapa 172 do `docs/qa/04-PLANO.md` (RAG-01, elo de UI).
 *
 * Medido no banco de produção em 02/12/2026:
 *  - `cron.job` tem 27 jobs ativos e **nenhum** chama `rag-embed-backfill`;
 *  - `cron_schedules`, a tabela que o job `cron-executor-tick` varre a cada minuto,
 *    tem **0 linhas**.
 *
 * Medido no repositório: os únicos dois chamadores de `rag-embed-backfill` são
 * `supabase/functions/doc-parse/index.ts:647` e
 * `supabase/functions/doc-rechunk/index.ts:224` — os dois invocam com service role,
 * e é nesse caminho que a edge varre `agent_memories_v2` sem embedding
 * (`rag-embed-backfill/index.ts:156-164`, dentro de `if (isInternal)`).
 *
 * Correção aplicada depois disso:
 *  - etapa 171: o cron passou a chamar `rag-embed-backfill` a cada 15 min
 *    (`20261204020000_cron_rag_embed_backfill.sql`);
 *  - etapa 172: o card passou a invocar a edge escopada por `workspace_id`, e a edge
 *    recusa `workspace_id` que não é o do chamador
 *    (`rag_embed_pending_*` verificam o vínculo em `workspace_members`).
 *
 * Este guard trava o contrato que torna o clique seguro: invocação SÓ com
 * `workspace_id` do próprio card, texto que não promete processo inexistente e
 * rótulos de estado.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const CAMINHO = 'src/components/metrics/EmbeddingCoverageCard.tsx';
const fonte = readFileSync(resolve(process.cwd(), CAMINHO), 'utf-8');
/** Sem comentários: eles citam de propósito os textos que o guard proíbe. */
const visivel = fonte.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const compacto = visivel.replace(/\s+/g, ' ');

describe('EmbeddingCoverageCard — nenhuma promessa de agendamento', () => {
  it('não afirma periodicidade do backfill', () => {
    // Qualquer "a cada N min/minutos/hora(s)" é promessa de cron.
    expect(compacto, 'voltou a prometer periodicidade sem existir cron').not.toMatch(
      /a cada \d+\s*(min|minuto|hora|h\b)/i,
    );
    expect(compacto, 'o texto "Backfill roda a cada 5 min" voltou').not.toMatch(/Backfill roda/i);
  });

  it('os rótulos descrevem estado, não processo em curso', () => {
    for (const mentira of ['Backfill em andamento', 'Backfill pendente']) {
      expect(compacto, `rótulo "${mentira}" afirma processo que não existe`).not.toContain(mentira);
    }
    expect(compacto).toContain('Cobertura parcial');
    expect(compacto).toContain('Sem cobertura');
  });

  it('o toast não promete "reenfileirar" sem dizer o que aconteceu de fato', () => {
    expect(compacto, 'o toast voltou a dizer "reenfileiradas para reprocessamento"').not.toMatch(
      /reenfileirad\w+ para reprocessamento/i,
    );
    // O toast tem que reportar o resultado medido da edge, não um enfileiramento.
    expect(compacto, 'o toast precisa dizer onde o reprocessamento continua').toMatch(
      /pr[óo]xima varredura/i,
    );
    expect(compacto, 'o toast precisa reportar quantos vetores foram gerados').toMatch(
      /vetorizada/,
    );
  });

  it('o botão de reprocessar continua existindo e chamando a RPC certa', () => {
    // O atalho errado seria remover o botão: a RPC existe, tem checagem de
    // permissão e é a ação certa. O defeito era o texto.
    expect(compacto).toContain('reset_embedding_dead_letter');
    expect(compacto).toContain('Reprocessar');
    expect(compacto, 'a tradução de "unauthorized" é o que explica a recusa ao usuário').toContain(
      'Apenas administradores podem reprocessar',
    );
  });

  it('o card invoca a edge escopada pelo próprio workspace, nunca sem escopo', () => {
    // Sem `workspace_id` a edge cai no caminho interno (service_role) e varre
    // TODOS os workspaces — é o achado de multi-inquilino que a etapa 172 fecha.
    const invoke = visivel.match(
      /functions\.invoke\(\s*'([^']+)'\s*,\s*\{([\s\S]{0,200}?)workspace_id:\s*workspaceId/,
    );
    expect(invoke, 'o card precisa invocar a edge no clique').not.toBeNull();
    expect(invoke?.[1]).toBe('rag-embed-backfill');
    // O grupo já é o trecho até `workspace_id: workspaceId` — basta existir.
    expect(invoke?.[2], 'a invocação precisa levar workspace_id').toBeTruthy();
  });

  it('os três estados de carregamento continuam na tela', () => {
    // `load()` já era um dos poucos exemplos corretos do repositório: erro,
    // vazio e dado. Esta etapa não podia estragar isso.
    expect(compacto).toMatch(/loading && !data/);
    expect(compacto).toMatch(/error \?/);
    expect(compacto).toMatch(/!data \|\| data\.total === 0/);
  });
});
