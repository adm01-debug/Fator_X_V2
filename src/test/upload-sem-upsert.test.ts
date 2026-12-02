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

  it('o segundo escritor do bucket MANTÉM upsert, porque lá ele é necessário', () => {
    // Correção de uma afirmação errada da versão anterior deste teste: o upload do
    // ingestion NÃO é o único escritor do bucket. `notebook-podcast-generate` também
    // escreve, e lá o `upsert: true` tem de FICAR — o client é `admin` (service_role),
    // que ignora a RLS do storage, e o podcast é regravado no mesmo caminho
    // (`podcasts/{workspace_id}/{id}.mp3`) a cada geração.
    //
    // Este caso existe para impedir que alguém "limpe por simetria" o upsert de lá
    // depois de ver que ele saiu daqui. São situações opostas: sob RLS o upsert é
    // inútil; com service_role ele é o que faz a regravação funcionar.
    const podcast = lerCodigo('supabase/functions/notebook-podcast-generate/index.ts');
    expect(podcast, 'o segundo escritor do bucket desapareceu').toMatch(
      /from\('knowledge-uploads'\)[\s\S]{0,200}\.upload\(/,
    );
    expect(
      podcast,
      'upsert removido do podcast: ele regrava o mesmo caminho e usa service_role, então precisa dele',
    ).toMatch(/upsert:\s*true/);
  });

  it('nenhum escritor novo sob RLS entrou no bucket sem decisão', () => {
    // Os dois escritores conhecidos. Um terceiro ponto de upload reprova aqui, para a
    // decisão "upsert ou não" ser tomada de propósito, com a regra acima na mão.
    for (const caminho of [
      'src/services/documentIngestionService.ts',
      'supabase/functions/notebook-podcast-generate/index.ts',
    ]) {
      const n = (
        lerCodigo(caminho).match(/from\(["']knowledge-uploads["']\)[\s\S]{0,200}?\.upload\(/g) ?? []
      ).length;
      expect(n, `${caminho}: número de uploads mudou`).toBe(1);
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
