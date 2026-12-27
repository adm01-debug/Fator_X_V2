import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Etapa 116 (RATE-01): os endpoints que gastam dinheiro por chamada precisam de
 * limite global, não por isolate. O `checkRateLimit` em memória permite
 * `maxRequests x número de isolates`, que cresce sob carga.
 *
 * Este teste trava as três peças que fazem o limite ser real:
 *   1. a RPC conta e registra na mesma instrução (sem janela entre ler e gravar);
 *   2. o helper falha ABERTO, mas registra — não derruba o produto nem perde o
 *      limite em silêncio;
 *   3. as funções de `RATE_LIMITS.oracle` usam o limitador compartilhado.
 */

const root = process.cwd();
const rpc = readFileSync(
  join(root, 'supabase', 'migrations', '20261204143000_rate_limit_compartilhado.sql'),
  'utf8',
);
const helper = readFileSync(
  join(root, 'supabase', 'functions', '_shared', 'rate-limiter-db.ts'),
  'utf8',
);

describe('check_rate_limit_shared', () => {
  it('conta e registra na mesma instrução', () => {
    expect(rpc).toMatch(/WITH\s+inserted\s+AS\s*\(\s*\n\s*INSERT INTO public\.rate_limit_hits/i);
    expect(rpc).toMatch(
      /SELECT count\(\*\) FROM public\.rate_limit_hits\s*\n?\s*WHERE identifier = p_identifier/,
    );
  });

  it('é SECURITY DEFINER com search_path fixo e não aberta a anon', () => {
    expect(rpc).toMatch(/SECURITY DEFINER/);
    expect(rpc).toMatch(/SET search_path TO 'public'/);
    expect(rpc).toMatch(/REVOKE ALL ON FUNCTION public\.check_rate_limit_shared/);
    expect(rpc).not.toMatch(/GRANT EXECUTE[^;]*TO anon/);
  });

  it('a tabela tem RLS e limpeza por idade', () => {
    expect(rpc).toMatch(/ALTER TABLE public\.rate_limit_hits ENABLE ROW LEVEL SECURITY/);
    expect(rpc).toMatch(/created_at < now\(\) - interval '10 minutes'/);
  });
});

describe('checkRateLimitShared', () => {
  it('falha aberto mas registra a falha em vez de escondê-la', () => {
    expect(helper).toMatch(/if \(error\) \{[\s\S]*?console\.error\(/);
    expect(helper).toMatch(/return \{ allowed: true, degraded: true \}/);
  });

  it('nega por padrão quando a resposta não diz allowed=true', () => {
    expect(helper).toMatch(
      /allowed: \(data as \{ allowed\?: boolean \} \| null\)\?\.allowed === true/,
    );
  });
});

describe('adoção', () => {
  const FUNCTIONS = [
    'oracle-research',
    'cerebro-query',
    // Etapa 203: tinha so contador em memoria do isolate.
    'oracle-council',
  ];

  for (const fn of FUNCTIONS) {
    it(`${fn} usa o limitador compartilhado no caminho do pedido`, () => {
      const src = readFileSync(join(root, 'supabase', 'functions', fn, 'index.ts'), 'utf8');
      expect(src).toMatch(/RATE_LIMITS\.oracle/);
      // O helper recebe o cliente com o JWT do usuário: a RPC é liberada para
      // `authenticated`, não para service_role.
      expect(src).toMatch(/checkRateLimitShared\(\s*supabase,[\s\S]{0,80}?RATE_LIMITS\.oracle,?\s*\)/);
      // O portão tem de barrar o pedido, não só medir. E a resposta de recusa não
      // pode devolver o resultado do limitador LOCAL, que acabou de aprovar —
      // era o defeito que fazia a recusa compartilhada depender do acaso.
      const portao =
        /if \(!sharedCheck\.allowed\) (\{[\s\S]*?\}|return [^;]+;)/.exec(src)?.[1] ?? '';
      expect(portao, 'sem portao para o limite compartilhado').not.toBe('');
      expect(portao).not.toMatch(/createRateLimitResponse\(rateCheck/);
      expect(portao).toMatch(/retryAfterMs/);
    });
  }

  it('nenhuma outra função caiu para o limitador em memória por engano', () => {
    // Guard inverso: se alguém adicionar RATE_LIMITS.oracle a uma função nova,
    // ela passa a precisar do compartilhado também — falha aqui, não em produção.
    const dir = join(root, 'supabase', 'functions');
    const culpadas: string[] = [];
    for (const entry of readdirSync(dir)) {
      const file = join(dir, entry, 'index.ts');
      try {
        const src = readFileSync(file, 'utf8');
        if (/RATE_LIMITS\.oracle/.test(src) && !FUNCTIONS.includes(entry)) culpadas.push(entry);
      } catch {
        // função sem index.ts
      }
    }
    expect(culpadas).toEqual([]);
  });
});
