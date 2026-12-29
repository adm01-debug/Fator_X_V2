import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod/v3';

/**
 * Prova de encaixe entre o trigger (migration 20261223182000) e o destinatário
 * (edge `slack-alert-dispatcher`): o JSON que o trigger corrigido envia precisa
 * passar no schema zod da função. O schema é lido do próprio index.ts e
 * avaliado aqui — não é cópia.
 */
const RAIZ = join(__dirname, '..', '..');
const FUNCAO = readFileSync(
  join(RAIZ, 'supabase', 'functions', 'slack-alert-dispatcher', 'index.ts'),
  'utf8',
);
const SQL = readFileSync(
  join(RAIZ, 'supabase', 'migrations', '20261223182000_dispatch_alerta_colunas_reais.sql'),
  'utf8',
);

function schemasDaFuncao() {
  const inicio = FUNCAO.indexOf('const AlertSchema');
  const marcaFim = "{ message: 'record or alert is required' });";
  const fim = FUNCAO.indexOf(marcaFim);
  if (inicio < 0 || fim < 0) throw new Error('AlertSchema/BodySchema não encontrados em index.ts');
  const fonte = FUNCAO.slice(inicio, fim + marcaFim.length);
  return new Function('z', `${fonte}\nreturn { AlertSchema, BodySchema };`)(z) as {
    BodySchema: z.ZodTypeAny;
  };
}

/**
 * Linha real de `public.security_alerts` (qdlnzopxrlsoljcrcmzv, 23/12/2026),
 * passada pela mesma expressão do trigger corrigido via SELECT — nada foi
 * inserido no banco.
 */
const PAYLOAD_DO_TRIGGER = {
  record: {
    id: '185e399f-24a6-40a3-b3cc-4aae87e627c9',
    workspace_id: null,
    category: 'database_health',
    severity: 'critical',
    title: 'Taxa de rollbacks: 404.02/min (delta 404 em 1.00 min)',
    metadata: {
      delta: 404,
      // o numeric do Postgres chega assim depois do JSON.parse da edge
      rate_per_min: 404.0199787879511,
      window_minutes: 0.99995055,
    },
  },
};

describe('alerta do banco encaixa no slack-alert-dispatcher', () => {
  const { BodySchema } = schemasDaFuncao();

  it('o JSON do trigger, com workspace_id NULL, passa no schema da edge', () => {
    const r = BodySchema.safeParse(PAYLOAD_DO_TRIGGER);
    expect(r.success).toBe(true);
  });

  it('aceita as severidades reais da tabela (CHECK: info/low/warning/medium/high/critical)', () => {
    for (const severity of ['info', 'low', 'warning', 'medium', 'high', 'critical']) {
      const r = BodySchema.safeParse({
        record: { ...PAYLOAD_DO_TRIGGER.record, severity },
      });
      expect(r.success, severity).toBe(true);
    }
  });

  it('title truncado em 300 pelo SQL cabe no max(300) do schema', () => {
    const r = BodySchema.safeParse({
      record: { ...PAYLOAD_DO_TRIGGER.record, title: 'a'.repeat(300) },
    });
    expect(r.success).toBe(true);
    expect(SQL).toContain(
      "left(COALESCE(NULLIF(NEW.message, ''), NEW.category, 'alerta de seguranca'), 300)",
    );
  });

  it('o trigger chama net.http_post, a única função http_post deste banco', () => {
    const corpo = SQL.slice(SQL.indexOf('AS $function$'));
    expect(corpo).toContain('PERFORM net.http_post(');
    expect(corpo).not.toContain('extensions.http_post');
    expect(SQL).toMatch(/SET search_path TO 'public', 'net'/);
  });

  it('sem workspace, a edge procura a rota global em vez de comparar por igualdade', () => {
    expect(FUNCAO).toContain(".is('workspace_id', null)");
  });
});
