/**
 * `webhook-receiver` — autenticação por lista branca, não por casos conhecidos.
 *
 * Etapa 111 do `docs/qa/04-PLANO.md` (WH-PUB-01).
 *
 * Medido em produção em 04/12/2026 (`public.webhook_endpoints`):
 * `total = 0`, `is_public = true = 0`, `auth_type` fora de
 * (`hmac_sha256`,`bearer`,`api_key`) = 0. Ou seja: a porta estava fechada
 * **por falta de linha**, não por defesa. A correção é preventiva.
 *
 * O defeito: a cadeia terminava em `else` que só olhava `is_public`. A CHECK da
 * coluna permite `'none'`, `'header'` e `'basic'` — os três caíam nesse `else` e
 * passavam sem credencial quando a linha era pública. `'basic'` em particular
 * parecia autenticado e não era verificado em lugar nenhum.
 *
 * Este guard trava a regra, não o layout: qualquer `auth_type` que não seja os
 * três verificados é negado com 401, e `is_public` não abre exceção.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const fonte = readFileSync(
  resolve(process.cwd(), 'supabase/functions/webhook-receiver/index.ts'),
  'utf-8',
);
const semComentario = fonte.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const compacto = semComentario.replace(/\s+/g, ' ');

describe('webhook-receiver — lista branca de auth_type', () => {
  it('verifica exatamente os três auth_type com segredo', () => {
    for (const tipo of ['hmac_sha256', 'bearer', 'api_key']) {
      expect(compacto, `auth_type '${tipo}' deixou de ser verificado`).toContain(
        `webhook.auth_type === '${tipo}'`,
      );
    }
  });

  it('o ramo final nega sempre, sem consultar is_public', () => {
    // Se `is_public` voltar a aparecer depois do último `else if`, um webhook
    // público volta a aceitar payload sem assinatura.
    const aposUltimoIf = compacto.slice(compacto.lastIndexOf("webhook.auth_type === 'api_key'"));
    expect(aposUltimoIf, 'is_public abrindo exceção outra vez').not.toContain('is_public');
  });

  it('o ramo final devolve 401 e diz qual auth_type recusou', () => {
    const aposUltimoIf = compacto.slice(compacto.lastIndexOf("webhook.auth_type === 'api_key'"));
    expect(aposUltimoIf).toMatch(/rejected', 401/);
    expect(aposUltimoIf, 'sem dizer o motivo, o dono do webhook não sabe o que corrigir').toMatch(
      /Unsupported auth_type/,
    );
    expect(aposUltimoIf, 'o erro precisa citar o valor recebido').toMatch(
      /auth_type: \$\{String\(webhook\.auth_type\)\}/,
    );
  });

  it('a recusa acontece antes do dedupe/gravacao do evento', () => {
    const idxRecusa = compacto.indexOf('Unsupported auth_type');
    const idxDedupe = compacto.indexOf('webhook_events');
    expect(idxRecusa).toBeGreaterThan(-1);
    expect(idxDedupe).toBeGreaterThan(-1);
    expect(idxRecusa, 'payload não autenticado não pode chegar ao processamento').toBeLessThan(
      idxDedupe,
    );
  });
});

describe('webhook-receiver — sem despacho, sem "processed"', () => {
  it('não marca o evento como processado enquanto o alvo não é disparado', () => {
    const fonte = readFileSync(
      resolve(process.cwd(), 'supabase/functions/webhook-receiver/index.ts'),
      'utf8',
    );

    expect(fonte).not.toContain("status: 'processed'");
    expect(fonte).toContain('dispatched: false');
  });
});
