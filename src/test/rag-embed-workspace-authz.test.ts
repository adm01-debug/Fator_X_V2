/**
 * Reprocessamento de embedding por workspace — o clique do card não pode
 * processar dado de outro inquilino.
 *
 * Etapa 172 do `docs/qa/04-PLANO.md` (RAG-01, caminho 3 — autorizado pelo dono).
 *
 * A edge `rag-embed-backfill` roda com `SUPABASE_SERVICE_ROLE_KEY`. Antes desta
 * etapa ela só aceitava chamada externa com `document_id` de um documento do
 * próprio workspace; sem `document_id`, o único caminho era o interno (cron), que
 * varre `agent_memories_v2` de TODO o banco. Liberar o clique sem escopo faria um
 * usuário disparar trabalho (e custo de provedor) sobre dado de outro inquilino.
 *
 * Contrato travado aqui:
 *  1. a edge recusa `workspace_id` diferente do workspace do chamador;
 *  2. a edge lê as pendências por RPC que checa vínculo (`rag_embed_pending_*`),
 *     nunca por consulta direta à service_role;
 *  3. as RPCs exigem `workspace_members` com o `auth.uid()` do chamador.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { resolve } from 'path';

const raiz = process.cwd();
const edgeBruta = readFileSync(
  resolve(raiz, 'supabase/functions/rag-embed-backfill/index.ts'),
  'utf-8',
);
const edge = edgeBruta.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const edgeCompacta = edge.replace(/\s+/g, ' ');

const migrationsDir = resolve(raiz, 'supabase/migrations');
const migrationNome = readdirSync(migrationsDir).find((f) =>
  f.endsWith('_rag_embed_backfill_escopo_por_workspace.sql'),
);
const migration = migrationNome
  ? readFileSync(resolve(migrationsDir, migrationNome), 'utf-8').replace(/--[^\n]*/g, '')
  : '';

describe('rag-embed-backfill — escopo por workspace', () => {
  it('existe a migration que cria as RPCs de pendência', () => {
    expect(migrationNome, 'sem escopo no banco, a edge não tem como autorizar').toBeTruthy();
    expect(migration).toMatch(/FUNCTION public\.rag_embed_pending_memories\(_workspace_id uuid\)/);
    expect(migration).toMatch(/FUNCTION public\.rag_embed_pending_chunks\(_workspace_id uuid\)/);
  });

  it('as RPCs só devolvem linhas de quem é membro do workspace', () => {
    const corpo = migration.replace(/\s+/g, ' ');
    const checagens = corpo.match(/EXISTS \( SELECT 1 FROM public\.workspace_members wm/g) ?? [];
    // Duas RPCs, duas checagens de vínculo.
    expect(checagens.length, 'RPC sem checar workspace_members vaza pendência alheia').toBe(2);
    expect(corpo).toMatch(/wm\.user_id = auth\.uid\(\)/);
    expect(corpo, 'SECURITY DEFINER sem search_path fixo é sequestro de search_path').toMatch(
      /SECURITY DEFINER SET search_path = public/,
    );
    expect(corpo, 'anon não pode executar').toMatch(
      /REVOKE ALL ON FUNCTION public\.rag_embed_pending_memories\(uuid\) FROM PUBLIC, anon/,
    );
  });

  it('a edge recusa workspace_id que não é o do chamador', () => {
    expect(edgeCompacta).toMatch(/scopeWorkspaceId !== callerWorkspaceId/);
    expect(edgeCompacta, 'a recusa precisa ser 403 explícito').toMatch(
      /workspace_id nao pertence ao usuario/,
    );
  });

  it('a edge usa a RPC de escopo, não a consulta global da service_role', () => {
    expect(edgeCompacta).toContain("rpc('rag_embed_pending_memories'");
    expect(edgeCompacta).toContain("rpc('rag_embed_pending_chunks'");
  });

  it('a chamada de usuário sem document_id só segue escopada', () => {
    // Se alguém remover o portão, `!scopeDocumentId` cairia no fluxo interno e
    // varreria o banco inteiro.
    expect(edgeCompacta).toMatch(/if \(!scopeDocumentId\) \{ return await runWorkspaceScoped\(/);
  });
});
