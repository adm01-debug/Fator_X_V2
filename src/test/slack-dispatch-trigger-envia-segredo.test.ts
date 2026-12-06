import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const RAIZ = join(__dirname, '..', '..');
const MIGRATIONS = join(RAIZ, 'supabase', 'migrations');
const FUNCAO = join(RAIZ, 'supabase', 'functions', 'slack-alert-dispatcher', 'index.ts');

function migrations(): string[] {
  return readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql'));
}

function migration(prefixo: string): string {
  const arquivo = migrations().find((f) => f.startsWith(prefixo));
  if (!arquivo) throw new Error(`migration ${prefixo} não encontrada`);
  return readFileSync(join(MIGRATIONS, arquivo), 'utf8');
}

/** Remove comentário de linha, respeitando strings — o próprio arquivo cita os tokens medidos. */
function semComentarios(sql: string): string {
  return sql
    .split('\n')
    .map((linha) => linha.replace(/--.*$/, ''))
    .join('\n');
}

describe('etapa 073 — trigger de alerta fala com a porta de máquina', () => {
  const sql = semComentarios(migration('20261204130000'));

  it('envia o segredo no header x-slack-dispatch-secret', () => {
    expect(sql).toContain("'x-slack-dispatch-secret'");
  });

  it('não embute mais a chave anon no corpo da função', () => {
    expect(sql).not.toMatch(/eyJhbGciOiJIUzI1NiI/);
    expect(sql).not.toMatch(/'Authorization',\s*'Bearer '/);
  });

  it('lê URL e segredo do vault, não de literal', () => {
    expect(sql).toContain('vault.decrypted_secrets');
    expect(sql).toContain("'slack_dispatch_secret'");
    expect(sql).toContain("'slack_dispatch_url'");
  });

  it('sem segredo configurado, avisa e não chama a função', () => {
    const antesDoPost = sql.slice(0, sql.indexOf('http_post'));
    expect(antesDoPost).toContain('RETURN NEW');
    expect(antesDoPost).toContain('RAISE WARNING');
  });

  it('a porta de máquina da função compara o mesmo header', () => {
    const funcao = readFileSync(FUNCAO, 'utf8');
    expect(funcao).toContain("req.headers.get('x-slack-dispatch-secret')");
    expect(funcao).toContain("Deno.env.get('SLACK_DISPATCH_SECRET')");
  });
});
