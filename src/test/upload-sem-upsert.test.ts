import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 118 do `docs/qa/04-PLANO.md` (STOR-01).
 *
 * O upload usava `upsert: true`. `upsert` só tem efeito quando o objeto já existe, e
 * nesse caso a operação é um UPDATE — para o qual o bucket `knowledge-uploads` **não
 * tem policy** (medido em produção em 02/12/2026: SELECT, INSERT e DELETE, nada mais).
 * Era código morto que, se algum dia fosse exercitado, devolveria erro de RLS opaco em
 * vez de "objeto já existe".
 *
 * O plano alerta contra o atalho de "acrescentar a policy de UPDATE por simetria":
 * ampliar permissão de escrita para habilitar um caminho que ninguém usa. Este guard
 * trava a decisão oposta — a que foi tomada.
 */
function lerSrc(caminho: string): string {
  return readFileSync(resolve(process.cwd(), caminho), 'utf-8');
}

/** Sem comentários: os próprios comentários citam `retryIngestion` e `upsert`. */
function lerCodigo(caminho: string): string {
  return lerSrc(caminho)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
}

describe('upload de documento — sem upsert', () => {
  it('o upload não pede upsert', () => {
    const src = lerSrc('src/services/documentIngestionService.ts');
    const i = src.indexOf("storage.from('knowledge-uploads').upload(");
    expect(i, 'ponto de upload não encontrado').toBeGreaterThan(-1);
    const bloco = src.slice(i, i + 400);
    expect(bloco, 'upsert: true de volta — UPDATE sem policy, erro de RLS opaco').not.toMatch(
      /upsert:\s*true/,
    );
    expect(bloco).toMatch(/upsert:\s*false/);
  });

  it('o caminho do objeto continua incluindo o id da ingestão (nunca colide)', () => {
    const src = lerSrc('src/services/documentIngestionService.ts');
    // É isso que torna o upsert desnecessário: UUID novo a cada chamada.
    expect(src).toMatch(
      /const storagePath = `\$\{user\.id\}\/\$\{ingestion\.id\}\/\$\{file\.name\}`/,
    );
  });

  it('a retentativa não reenvia o arquivo', () => {
    const codigo = lerCodigo('src/services/documentIngestionService.ts');
    // `retryIngestion` reaproveita o storage_path e só reinvoca o parse. Se algum dia
    // passar a reenviar, o upsert volta a ser necessário — e este caso quebra primeiro.
    const i = codigo.indexOf('retryIngestion');
    expect(i, 'retryIngestion não encontrada').toBeGreaterThan(-1);
    const bloco = codigo.slice(i);
    expect(bloco, 'retryIngestion voltou a fazer upload: reavalie a policy de UPDATE').not.toMatch(
      /storage\.from\('knowledge-uploads'\)\.upload\(/,
    );
  });

  it('só existe um ponto de escrita no bucket', () => {
    for (const caminho of [
      'src/services/documentIngestionService.ts',
      'src/services/notebookPodcastsService.ts',
    ]) {
      const uploads = (
        lerSrc(caminho).match(/storage\.from\(["']knowledge-uploads["']\)\.upload\(/g) ?? []
      ).length;
      const esperado = caminho.includes('documentIngestion') ? 1 : 0;
      expect(uploads, `${caminho}: número de uploads mudou`).toBe(esperado);
    }
  });

  it('o comentário que afirmava reupload foi corrigido', () => {
    const src = lerSrc('src/services/documentIngestionService.ts');
    expect(
      src,
      'o comentário voltou a afirmar reupload/upsert, que as policies tornam impossível',
    ).not.toMatch(/Reupload\/upsert pode ter substituído o binário/);
  });
});
