/**
 * documentIngestionService — o arquivo onde o handler de rejeição vazio sobreviveu.
 *
 * `deleteIngestion` tinha, de propósito, duas exclusões com o erro jogado fora:
 *
 *   await supabase.from('chunks').delete().eq(...).then(() => {}, () => {});
 *   await supabase.from('documents').delete().eq(...).then(() => {}, () => {});
 *
 * É o mesmo padrão que `src/test/silent-error-guard.test.ts` já reprova no CI — mas
 * aquele guard varre apenas `supabase/functions`, então `src/` acumulou o padrão sem
 * ninguém notar. Efeito: o registro da ingestão era apagado e sobravam chunks órfãos
 * (visíveis na busca) e um documento fantasma, sem nenhuma forma de tentar de novo.
 *
 * Convenção aplicada (etapa 208): transição de estado e exclusão de dado lançam;
 * remoção do arquivo no bucket continua best-effort, com `logger.error`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabase: m.getSharedSupabaseMock('doc-ingestion').client };
});

// O servico usa o dual client (ADR-006); mesma instancia do mock compartilhado.
vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('doc-ingestion').client };
});

const mocks = vi.hoisted(() => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/logger', () => ({ logger: mocks.logger }));

import { deleteIngestion, retryIngestion } from '@/services/documentIngestionService';

const db = getSharedSupabaseMock('doc-ingestion');
const RLS = { message: 'permission denied for table', code: '42501' };

const ING = {
  id: 'i1',
  document_id: 'd1',
  storage_path: 'ws1/arquivo.pdf',
  collection_id: 'c1',
  filename: 'arquivo.pdf',
  mime: 'application/pdf',
  status: 'ready',
} as never;

beforeEach(() => {
  db.reset();
  db.setResult({ data: null, error: null });
  mocks.logger.error.mockReset();
});

describe('nenhum handler de rejeição vazio no arquivo', () => {
  it('não há `.then(() => {}, () => {})` nem `.catch(() => {})`', () => {
    // O comando de verificação do plano é um grep de uma linha só; o prettier
    // quebrou o `.then(...)` em várias linhas, então aquele grep dá falso
    // negativo. Este teste olha o arquivo sem depender da formatação.
    const src = readFileSync(
      resolve(process.cwd(), 'src/services/documentIngestionService.ts'),
      'utf-8',
    ).replace(/\s+/g, ' ');

    expect(src, 'handler de rejeição vazio em .then()').not.toMatch(
      /\.then\(\s*\(\s*\)\s*=>\s*\{\s*\}\s*,\s*\(\s*\)\s*=>\s*\{\s*\}\s*,?\s*\)/,
    );
    expect(src, 'handler vazio em .catch()').not.toMatch(/\.catch\(\s*\(\s*\)\s*=>\s*\{\s*\}\s*\)/);
  });
});

describe('deleteIngestion', () => {
  it('lança quando os chunks não podem ser apagados, preservando o registro da ingestão', async () => {
    db.setTableResult('chunks', { data: null, error: RLS });

    await expect(deleteIngestion(ING)).rejects.toMatchObject({ code: '42501' });

    // A prova de que o registro sobrevive: o delete de document_ingestions
    // nunca foi alcançado, então o usuário pode repetir a exclusão.
    expect(db.calls.from).not.toHaveBeenCalledWith('document_ingestions');
  });

  it('lança quando o documento não pode ser apagado', async () => {
    db.setTableResult('chunks', { data: null, error: null });
    db.setTableResult('documents', { data: null, error: RLS });

    await expect(deleteIngestion(ING)).rejects.toMatchObject({ code: '42501' });
    expect(db.calls.from).not.toHaveBeenCalledWith('document_ingestions');
  });

  it('remove o registro mesmo com o arquivo do bucket recusado, mas registra o erro', async () => {
    db.setTableResult('storage:knowledge-uploads', {
      data: null,
      error: { message: 'Object not found' },
    });
    db.setTableResult('chunks', { data: null, error: null });
    db.setTableResult('documents', { data: null, error: null });
    db.setTableResult('document_ingestions', { data: null, error: null });

    await expect(deleteIngestion(ING)).resolves.toBeUndefined();
    expect(mocks.logger.error).toHaveBeenCalledWith('ingestao.removerArquivo.falhou', {
      ingestion_id: 'i1',
      storage_path: 'ws1/arquivo.pdf',
      error: 'Object not found',
    });
  });
});

describe('retryIngestion', () => {
  it('lança quando a volta para "parsing" é recusada, em vez de deixar a ingestão travada', async () => {
    // A leitura e a escrita são na mesma tabela, então o erro aparece já na
    // leitura — que é o comportamento correto e também era o anterior. O caso
    // que esta etapa muda é o da escrita, coberto pelo teste de estado abaixo.
    db.setTableResult('document_ingestions', { data: null, error: RLS });

    await expect(retryIngestion('i1')).rejects.toMatchObject({ code: '42501' });
  });
});

describe('retryIngestion — a escrita do estado', () => {
  const LINHA = {
    id: 'i1',
    collection_id: 'c1',
    filename: 'arquivo.pdf',
    mime: 'application/pdf',
    storage_path: 'ws1/arquivo.pdf',
    document_id: null,
  };

  it('leitura boa e escrita recusada: lança, e não manda processar', async () => {
    db.setTableResult('document_ingestions', { data: LINHA, error: null });
    // Só depois da leitura a tabela passa a recusar: é a escrita que falha.
    (db.calls.update ??= vi.fn()).mockImplementationOnce(() => {
      db.setTableResult('document_ingestions', { data: null, error: RLS });
    });
    await expect(retryIngestion('i1')).rejects.toMatchObject({ code: '42501' });
    expect(db.calls.update).toHaveBeenCalledTimes(1);
    expect(db.calls.invoke?.mock.calls ?? []).toEqual([]);
  });

  it('com tudo certo, volta a ingestão pedida para "parsing" e aciona o doc-parse', async () => {
    db.setTableResult('document_ingestions', { data: LINHA, error: null });
    await retryIngestion('i1');
    expect(db.calls.update).toHaveBeenCalledWith({
      status: 'parsing',
      progress_pct: 10,
      error_message: null,
    });
    expect(db.calls.eq).toHaveBeenCalledWith('id', 'i1');
    expect(db.calls.invoke).toHaveBeenCalledWith('doc-parse', {
      body: {
        ingestion_id: 'i1',
        collection_id: 'c1',
        filename: 'arquivo.pdf',
        mime: 'application/pdf',
        storage_path: 'ws1/arquivo.pdf',
      },
    });
  });
});

describe('transições de estado da ingestão não são silenciosas', () => {
  it('as duas gravações de status lançam o erro do banco', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/services/documentIngestionService.ts'),
      'utf-8',
    );
    // `status: 'parsing'` aparece duas vezes: no upload e no retry. As duas
    // precisam ter a checagem logo depois.
    const ocorrencias = [...src.matchAll(/status: 'parsing'/g)];
    expect(ocorrencias.length).toBe(2);
    for (const m of ocorrencias) {
      const depois = src.slice(m.index ?? 0, (m.index ?? 0) + 260);
      expect(depois, 'gravação de status sem checagem de erro').toMatch(
        /if \(erro\w+\) throw erro/,
      );
    }
  });
});
