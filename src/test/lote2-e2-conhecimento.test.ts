/**
 * Conhecimento e busca: cache por usuário (A0705), ingestão que não finge sucesso (A0704), linhas
 * com dono (A0693, A0694, A0764, MT-1, MM-1), backlog do Slack (A0706) e LGPD (A0731).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carregar,
  carregarEdge,
  estado,
  gravado,
  interceptarFetch,
  json,
  limparEstado,
  pedido,
  type Handler,
  type Linha,
} from './lote2-e2-suporte';

vi.mock('https://deno.land/x/xhr@0.1.0/mod.ts', () => ({}));
vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e2-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e2-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e2-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.168.0/encoding/base64.ts', async () => (await import('./lote2-e2-suporte')).modBase64); // prettier-ignore
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e2-suporte')).modTelemetria); // prettier-ignore

const WS = '22222222-2222-4222-8222-222222222222';
const BASE = '44444444-4444-4444-8444-444444444444';
const DOC = '55555555-5555-4555-8555-555555555555';

// Um usuário por teste: a cota por minuto é por pessoa e o contador vive no módulo.
let eu = 'u0';
let proximo = 0;
const meu = (corpo: unknown, cabecalhos: Record<string, string> = {}) =>
  pedido(corpo, `Bearer usuario:${eu}`, cabecalhos);

beforeEach(() => {
  limparEstado();
  eu = `u${++proximo}`;
  estado.tabelas.workspace_members = [{ id: 'm1', user_id: eu, workspace_id: WS }];
});

describe('semantic-search', () => {
  it('a mesma busca de outro usuário não recebe o resultado guardado do primeiro', async () => {
    const buscar = await carregarEdge('semantic-search');
    interceptarFetch(() => json({}, 500));
    estado.tabelas.chunks = [{ id: 'c1', document_id: null, content: 'tabela de comissão do A' }];
    const como = async (usuario: string) =>
      (await buscar(pedido({ query: 'tabela de comissão' }, `Bearer usuario:${usuario}`))).json();
    expect((await como('ana')).results).toHaveLength(1);
    // A RLS do outro cliente não devolve nada.
    estado.tabelas.chunks = [];
    expect(await como('bia')).toMatchObject({ cached: false, results: [] });
    expect(await como('ana')).toMatchObject({ cached: true });
  });
});

describe('rag-ingest', () => {
  let ingerir: Handler;
  const enviar = () =>
    ingerir(
      meu({ document_id: DOC, content: 'texto do documento' }, { accept: 'text/event-stream' }),
    );
  /** Lê como a tela lê: até o fim, ou até o stream cair. */
  const lerAteOFim = async (res: Response) => {
    const leitor = res.body!.getReader();
    let texto = '';
    try {
      for (;;) {
        const { done, value } = await leitor.read();
        if (done) return { texto, caiu: false };
        texto += new TextDecoder().decode(value);
      }
    } catch {
      return { texto, caiu: true };
    }
  };

  beforeAll(async () => {
    ingerir = await carregarEdge('rag-ingest');
  });
  beforeEach(() => {
    estado.tabelas.documents = [{ id: DOC, workspace_id: WS, status: 'pending' }];
    interceptarFetch(() => json({ embeddings: [[0.1]], model: 'm' }));
  });

  it('os trechos nascem no workspace do documento e com autor', async () => {
    const { caiu } = await lerAteOFim(await enviar());
    expect(caiu).toBe(false);
    expect(gravado('chunks')[0]).toMatchObject({ workspace_id: WS, user_id: eu });
    expect(estado.tabelas.documents[0].status).toBe('indexed');
  });

  it('falha ao gravar derruba o stream e marca o documento como falho', async () => {
    estado.erros['chunks:insert'] = { code: '42501', message: 'row-level security' };
    const { texto, caiu } = await lerAteOFim(await enviar());
    expect(caiu).toBe(true);
    expect(texto).not.toContain('complete');
    expect(estado.tabelas.documents[0].status).toBe('failed');
  });

  it('documento que o usuário não enxerga é 404', async () => {
    estado.tabelas.documents = [];
    expect((await enviar()).status).toBe(404);
  });
});

describe('linhas que o próprio usuário consegue ler depois', () => {
  it('kb-analyze-gaps grava a lacuna com dono e cobra o workspace da base', async () => {
    const analisar = await carregarEdge('kb-analyze-gaps');
    estado.tabelas.knowledge_bases = [{ id: BASE, workspace_id: WS }];
    estado.tabelas.oracle_history = [
      { user_id: eu, query: 'qual o prazo?', confidence_score: 0.1 },
    ];
    estado.tabelas.kb_query_gaps = [
      { id: 'g1', knowledge_base_id: BASE, status: 'open', query: 'qual o prazo?' },
    ];
    const chamadas = interceptarFetch(() => json({ content: '{"topic":"Prazo","outline":[]}' }));
    expect((await analisar(meu({ knowledge_base_id: BASE }))).status).toBe(200);
    expect(gravado('kb_query_gaps', 'upsert')[0]).toMatchObject({ workspace_id: WS, user_id: eu });
    expect(chamadas[0].corpo.workspace_id).toBe(WS);
  });

  it('kb-translate-article grava a tradução com dono', async () => {
    const traduzir = await carregarEdge('kb-translate-article');
    estado.tabelas.kb_articles = [
      { id: DOC, title: 'T', language: 'pt', content_json: {}, knowledge_bases: { workspace_id: WS } }, // prettier-ignore
    ];
    interceptarFetch(() => json({ content: '{"title":"T","content":{}}' }));
    const res = await traduzir(meu({ article_id: DOC, target_language: 'en' }));
    expect(res.status).toBe(200);
    expect(gravado('kb_translations')[0]).toMatchObject({ workspace_id: WS, user_id: eu });
  });

  it('memory-tools grava o autor e a origem digitada', async () => {
    const memoria = await carregarEdge('memory-tools');
    const res = await memoria(
      meu({ tool: 'memory_save', params: { content: 'cliente prefere azul', source: 'Reunião' } }), // prettier-ignore
    );
    expect(res.status).toBe(200);
    expect(gravado('agent_memories')[0]).toMatchObject({
      user_id: eu,
      workspace_id: WS,
      source: 'Reunião',
    });
  });

  it('memory-manager grava o autor', async () => {
    const memoria = await carregarEdge('memory-manager');
    expect((await memoria(meu({ action: 'add', content: 'x' }))).status).toBe(200);
    expect(gravado('agent_memories')[0]).toMatchObject({ user_id: eu, workspace_id: WS });
  });
});

describe('lgpd-manager', () => {
  it('falha de consulta na exportação não vira 200', async () => {
    const lgpd = await carregarEdge('lgpd-manager');
    estado.erros['traces:select'] = { message: 'timeout' };
    expect((await lgpd(meu({ action: 'export_data' }))).status).toBe(500);
  });

  it('exclusão que falhou em uma tabela diz qual e deixa o pedido em aberto', async () => {
    const lgpd = await carregarEdge('lgpd-manager');
    estado.erros['traces:delete'] = { message: 'timeout' };
    const corpo = await (await lgpd(meu({ action: 'delete_data' }))).json();
    expect(corpo.failed).toEqual(['traces']);
    expect(gravado('data_deletion_requests')[0]).toMatchObject({
      status: 'pending',
      completed_at: null,
    });
  });
});

describe('podcast do caderno', () => {
  it('o roteiro vai inteiro para a voz, em blocos que o TTS aceita (A0736)', async () => {
    const { dividirRoteiro } = await carregar('notebook-podcast-generate/roteiro.ts');
    const paragrafo = 'Uma frase curta sobre canecas. '.repeat(40).trim();
    const roteiro = [...Array(8).fill(paragrafo), 'x'.repeat(9_000), 'Fim.'].join('\n\n');
    const blocos: string[] = dividirRoteiro(roteiro);
    expect(Math.max(...blocos.map((b) => b.length))).toBeLessThanOrEqual(4_000);
    expect(blocos.join('').replace(/\s/g, '')).toBe(roteiro.replace(/\s/g, ''));
    expect(blocos.slice(0, 2).every((b) => b.endsWith('.'))).toBe(true);
  });
});

describe('backlog do Slack', () => {
  /** `conversations.history` falso: do mais novo para o mais antigo, paginado. */
  const canal = (total: number, inicio = 1_700_000_000) => {
    const todas = Array.from({ length: total }, (_, i) => ({ ts: `${inicio + i}.000000` }));
    return async ({
      oldest,
      latest,
      cursor,
    }: {
      oldest: string;
      latest?: string;
      cursor?: string;
    }) => {
      // prettier-ignore
      const janela = todas
        .filter((m) => Number(m.ts) > Number(oldest) && (!latest || Number(m.ts) < Number(latest)))
        .reverse();
      const de = Number(cursor ?? 0);
      const proximo = de + 200 < janela.length ? String(de + 200) : undefined;
      return { mensagens: janela.slice(de, de + 200), proximo };
    };
  };
  const lerTudo = async (total: number) => {
    const { lerMaisAntigas } = await carregar('slack-rag-sync/backlog.ts');
    const lerPagina = canal(total);
    const lidas: string[] = [];
    let ponteiro = '0';
    for (let i = 0; i < total; i++) {
      const { mensagens, restam } = await lerMaisAntigas(lerPagina, ponteiro, 500);
      lidas.push(...mensagens.map((m: Linha) => String(m.ts)));
      ponteiro = lidas[lidas.length - 1] ?? ponteiro;
      if (!restam) break;
    }
    return lidas;
  };

  it.each([30, 3_000, 12_000])(
    '%i mensagens entram todas, em ordem e sem repetir',
    async (total) => {
      const lidas = await lerTudo(total);
      expect(lidas).toHaveLength(total);
      expect(new Set(lidas).size).toBe(total);
      expect([...lidas].sort()).toEqual(lidas);
    },
  );
});
