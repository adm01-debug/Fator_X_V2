/**
 * INT-001 do `docs/pendencias/_ordem.md` — a chave BYO do cliente voltou a ser lida.
 *
 * A migration `20260405225419` apagou `workspace_secrets.key_value`. O código não
 * acompanhou: o `select('key_value')` voltava 400 no PostgREST, o `data` ficava
 * nulo e a chave do workspace nunca entrava na cadeia de provedores — o cliente
 * pagava a chave da plataforma sem saber. No Bitrix era pior: `bitrix24-api` lia o
 * token sem filtrar `workspace_id`, então um cliente podia ser atendido com o
 * token de outro.
 *
 * Aqui se trava o contrato, não a implementação de cada edge (Deno não roda no
 * vitest): nenhum caminho pode voltar a pedir a coluna removida, e a leitura de
 * segredo precisa sair por `workspace_secret_value()` no `service_role` — a única
 * forma de o navegador nunca ver o valor.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const RAIZ = path.resolve(__dirname, '../..');
const ler = (rel: string) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');

// Todas as edges que liam `workspace_secrets.key_value`. A lista é conferida
// contra o disco no último teste: edge nova que volte a pedir a coluna falha aqui.
const EDGES_QUE_LEEM_SEGREDO = [
  'supabase/functions/llm-gateway/index.ts',
  'supabase/functions/crm-bitrix-sync/index.ts',
  'supabase/functions/whatsapp-webhook/index.ts',
  'supabase/functions/whatsapp-outbound/index.ts',
  'supabase/functions/rag-embed-v2/index.ts',
  'supabase/functions/rag-rerank-v2/index.ts',
  'supabase/functions/rag-rerank/index.ts',
  'supabase/functions/rag-ingest/index.ts',
  'supabase/functions/eval-judge/index.ts',
];

describe('segredo de integração do workspace (INT-001)', () => {
  it.each(EDGES_QUE_LEEM_SEGREDO)('%s não pede mais a coluna removida', (arquivo) => {
    const fonte = ler(arquivo);
    expect(fonte).not.toMatch(/select\([^)]*key_value[^)]*\)/);
    expect(fonte).not.toMatch(/\.update\(\{[^}]*key_value/);
  });

  it.each(EDGES_QUE_LEEM_SEGREDO)('%s lê o valor pela função do servidor', (arquivo) => {
    const fonte = ler(arquivo);
    // Quem lê, usa a função; o OAuth é o outro lado (grava em `encrypted_value`).
    const lePelaFuncao =
      fonte.includes('workspace_secret_value') || fonte.includes('workspaceSecret');
    const gravaEmEncrypted =
      /encrypted_value\s*:/.test(fonte) && !/\bkey_value:\s*[^'\s]/.test(fonte);
    expect(lePelaFuncao || gravaEmEncrypted).toBe(true);
  });

  it('nenhuma edge do repositório pede a coluna removida', () => {
    const dir = path.join(RAIZ, 'supabase/functions');
    const infratores: string[] = [];
    for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entrada.isDirectory()) continue;
      const arquivo = path.join(dir, entrada.name, 'index.ts');
      if (!fs.existsSync(arquivo)) continue;
      const fonte = fs.readFileSync(arquivo, 'utf8');
      if (/select\([^)]*[^_]key_value/.test(fonte) || /eq\('key_value'/.test(fonte)) {
        infratores.push(entrada.name);
      }
    }
    expect(infratores).toEqual([]);
  });

  it('crm-bitrix-sync não busca token sem dizer de qual workspace', () => {
    // bitrix24-api/oauth/webhook saíram no sunset do Bitrix; o único leitor de
    // segredo do Bitrix que sobrou é o sincronizador de migração.
    const fonte = ler('supabase/functions/crm-bitrix-sync/index.ts');
    expect(fonte).toMatch(/getAccessToken\(\s*[\s\S]*?workspaceId: string/);
    expect(fonte).toMatch(/workspace_secret_value[\s\S]{0,200}p_workspace_id:\s*workspaceId/);
    expect(fonte).not.toMatch(/from\('workspace_secrets'\)[\s\S]{0,400}\.in\('key_name'/);
  });

  it('a migration cria a função e tira o acesso de anon e authenticated', () => {
    const dir = path.join(RAIZ, 'supabase/migrations');
    const arquivo = fs.readdirSync(dir).find((f) => f.includes('segredo_por_workspace_servidor'));
    expect(arquivo, 'migration do INT-001 ausente').toBeTruthy();
    const sql = ler(path.join('supabase/migrations', arquivo as string));
    expect(sql).toContain('FUNCTION public.workspace_secret_value(');
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.workspace_secret_value\(uuid, text\) FROM PUBLIC, anon, authenticated;/,
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.workspace_secret_value\(uuid, text\) TO service_role;/,
    );
  });

  it('girar a chave pela UI não escreve em key_value e não devolve o segredo', () => {
    const settings = ler('src/services/settingsService.ts');
    expect(settings).toContain("rpc('rotate_workspace_secret'");
    expect(settings).not.toMatch(/\.update\(\{\s*key_value/);

    const gateway = ler('src/services/llmGatewayService.ts');
    expect(gateway).not.toMatch(/\.update\(\{\s*key_value/);
    expect(gateway).toContain('encrypted_value');
  });
});
