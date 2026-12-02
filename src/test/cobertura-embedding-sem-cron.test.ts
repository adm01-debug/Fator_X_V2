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
 * Ou seja: reprocessamento de memória acontece quando um documento é enviado ou
 * refatiado, e em nenhum outro momento. A tela dizia "Backfill roda a cada 5 min".
 *
 * Este guard trava o texto, não o layout: ele falha se alguém devolver uma promessa
 * de periodicidade ao card sem antes criar o agendamento de verdade (etapa 171).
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

  it('o toast do botão não promete reprocessamento imediato', () => {
    // `reset_embedding_dead_letter` zera `embed_attempts`; não gera vetor.
    expect(compacto, 'o toast voltou a dizer "reenfileiradas para reprocessamento"').not.toMatch(
      /reenfileirad\w+ para reprocessamento/i,
    );
    expect(compacto, 'o toast precisa dizer quando o reprocessamento acontece').toMatch(
      /pr[óo]ximo envio ou refatiamento/i,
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

  it('o card não invoca a edge do navegador', () => {
    /*
     * `rag-embed-backfill` roda com SUPABASE_SERVICE_ROLE_KEY e, no caminho
     * interno, varre `agent_memories_v2` de TODOS os workspaces. Chamá-la do
     * front faria um usuário disparar processamento do dado de outro inquilino.
     * O plano é explícito: esse caminho não entra sem o dono.
     */
    expect(compacto, 'invocação de edge no clique: é achado de multi-inquilino').not.toMatch(
      /functions\.invoke/,
    );
    expect(compacto).not.toContain('rag-embed-backfill');
  });

  it('os três estados de carregamento continuam na tela', () => {
    // `load()` já era um dos poucos exemplos corretos do repositório: erro,
    // vazio e dado. Esta etapa não podia estragar isso.
    expect(compacto).toMatch(/loading && !data/);
    expect(compacto).toMatch(/error \?/);
    expect(compacto).toMatch(/!data \|\| data\.total === 0/);
  });
});
