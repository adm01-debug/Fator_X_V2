/** O podcast lia `document_ingestions.title/summary`, colunas que não existem. */
import { describe, it, expect } from 'vitest';
import {
  coletarCorpus,
  type LeitorCorpus,
} from '../../supabase/functions/notebook-podcast-generate/corpus';

// Só as colunas de produção que interessam aqui.
const COLUNAS: Record<string, string[]> = {
  notebook_notes: ['title', 'body_md', 'collection_id'],
  document_ingestions: ['document_id', 'collection_id', 'status'],
  documents: ['id', 'title', 'parsed_text', 'collection_id'],
};

function banco(linhas: Record<string, Array<Record<string, string | null>>>, falhaEm?: string) {
  return {
    from: (tabela: string) => ({
      select: (colunas: string) => {
        const inexistente = colunas.split(',').find((c) => !COLUNAS[tabela].includes(c.trim()));
        const resposta =
          tabela === falhaEm || inexistente
            ? { data: null, error: { message: `falha ${inexistente ?? ''}` } }
            : { data: linhas[tabela] ?? [], error: null };
        const filtro = {
          eq: (coluna: string, valor: string) => {
            // Só descarta a linha que declara a coluna com outro valor.
            resposta.data =
              resposta.data?.filter((l) => !(coluna in l) || l[coluna] === valor) ?? null;
            return filtro;
          },
          in: () => filtro,
          limit: () => filtro,
          then: (ok: (r: typeof resposta) => unknown) => Promise.resolve(resposta).then(ok),
        };
        return filtro;
      },
    }),
  } as unknown as LeitorCorpus;
}

describe('coletarCorpus', () => {
  it('monta o texto com o título e o conteúdo dos documentos ingeridos', async () => {
    const corpus = await coletarCorpus(
      banco({
        document_ingestions: [{ document_id: 'd1' }],
        documents: [{ title: 'Manual', parsed_text: 'Texto do manual' }],
      }),
      'nb',
    );
    expect(corpus).toBe('## Manual\nTexto do manual');
  });

  it('um documento grande não expulsa os outros', async () => {
    const corpus = await coletarCorpus(
      banco({
        document_ingestions: [{ document_id: 'd1' }, { document_id: 'd2' }],
        documents: [
          { title: 'Grande', parsed_text: 'a'.repeat(50_000) },
          { title: 'Pequeno', parsed_text: 'conteúdo pequeno' },
        ],
      }),
      'nb',
    );
    expect(corpus).toContain('conteúdo pequeno');
  });

  it('ignora documento de outro notebook apontado pela ingestão', async () => {
    const corpus = await coletarCorpus(
      banco({
        document_ingestions: [{ document_id: 'd1' }, { document_id: 'alheio' }],
        documents: [
          { title: 'Meu', parsed_text: 'texto meu', collection_id: 'nb' },
          { title: 'Alheio', parsed_text: 'segredo', collection_id: 'outro' },
        ],
      }),
      'nb',
    );
    expect(corpus).toBe('## Meu\ntexto meu');
  });

  it.each(['notebook_notes', 'document_ingestions', 'documents'])(
    'erro em %s não vira notebook vazio',
    async (tabela) => {
      await expect(
        coletarCorpus(banco({ document_ingestions: [{ document_id: 'd1' }] }, tabela), 'nb'),
      ).rejects.toThrow(tabela);
    },
  );
});
