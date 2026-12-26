/**
 * Junta o texto que vira roteiro: notas do notebook + documentos ingeridos nele.
 * `document_ingestions` não tem título nem texto: eles ficam em `documents`, via `document_id`.
 */
const LIMITE_CORPUS = 30_000;

type Resposta = {
  data: Array<Record<string, string | null>> | null;
  error: { message: string } | null;
};

interface Filtro extends PromiseLike<Resposta> {
  eq(coluna: string, valor: string): Filtro;
  in(coluna: string, valores: string[]): Filtro;
  limit(quantidade: number): Filtro;
}

export interface LeitorCorpus {
  from(tabela: string): { select(colunas: string): Filtro };
}

function linhas({ data, error }: Resposta, tabela: string) {
  if (error) throw new Error(`${tabela}: ${error.message}`);
  return data ?? [];
}

export async function coletarCorpus(db: LeitorCorpus, notebookId: string): Promise<string> {
  const [notasRes, ingestoesRes] = await Promise.all([
    db.from('notebook_notes').select('title, body_md').eq('collection_id', notebookId).limit(30),
    db
      .from('document_ingestions')
      .select('document_id')
      .eq('collection_id', notebookId)
      .eq('status', 'ready')
      .limit(10),
  ]);
  const notas = linhas(notasRes, 'notebook_notes');
  const ids = linhas(ingestoesRes, 'document_ingestions').flatMap((i) =>
    i.document_id ? [i.document_id] : [],
  );

  // Leitura com service_role e `document_id` é gravável pelo cliente (a RLS de INSERT não
  // o valida): sem o filtro por notebook, o texto de outro workspace entraria no roteiro.
  const docs = ids.length
    ? linhas(
        await db
          .from('documents')
          .select('title, parsed_text')
          .in('id', ids)
          .eq('collection_id', notebookId),
        'documents',
      )
    : [];
  // Cota por documento: sem ela o primeiro arquivo grande ocupa o corpus inteiro.
  const porDocumento = Math.floor(LIMITE_CORPUS / (docs.length || 1));

  return [
    ...notas.map((n) => `## ${n.title}\n${n.body_md ?? ''}`),
    ...docs.map((d) => `## ${d.title}\n${(d.parsed_text ?? '').slice(0, porDocumento)}`),
  ]
    .join('\n\n')
    .slice(0, LIMITE_CORPUS);
}
