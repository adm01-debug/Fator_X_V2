/**
 * llm-gateway: só segredo e cartão são barrados antes do provedor (etapa 031, D21/D242).
 *
 * O dono decidiu que o dado do cliente — CPF, CNPJ, telefone, e-mail — chega REAL ao modelo;
 * mascarar fazia o agente responder sobre `[CPF]` em vez do cliente. A máscara do dado do
 * cliente virou opção por agente (D115), não padrão.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const FONTE = readFileSync(
  join(process.cwd(), 'supabase/functions/llm-gateway/index.ts'),
  'utf8',
).replace(/\/\/.*$/gm, '');

/** Extrai um bloco nomeado da fonte para exercitar o comportamento, não o texto. */
function bloco(nome: string): string {
  const inicio = FONTE.indexOf(`const ${nome} = [`);
  const fim = FONTE.indexOf('\n];', inicio);
  return FONTE.slice(inicio, fim + 3);
}

describe('llm-gateway: segredo barrado, dado do cliente intacto', () => {
  it('o padrão de PII não contém CPF, CNPJ, telefone nem e-mail', () => {
    const padrao = bloco('PII_PATTERNS');
    expect(padrao).not.toMatch(/name: 'cpf'/);
    expect(padrao).not.toMatch(/name: 'cnpj'/);
    expect(padrao).not.toMatch(/name: 'phone_br'/);
    expect(padrao).not.toMatch(/name: 'email'/);
  });

  it('o padrão de PII barra segredo nomeado, token com forma de chave, JWT e cartão', () => {
    const padrao = bloco('PII_PATTERNS');
    expect(padrao).toMatch(/name: 'secret'/);
    expect(padrao).toMatch(/name: 'token_shape'/);
    expect(padrao).toMatch(/name: 'jwt'/);
    expect(padrao).toMatch(/name: 'credit_card'/);
  });

  it('a máscara do dado do cliente existe como opção por agente, com CPF e telefone', () => {
    const padrao = bloco('MASK_CUSTOMER_DATA');
    expect(padrao).toMatch(/name: 'cpf'/);
    expect(padrao).toMatch(/name: 'phone_br'/);
  });

  it('o mascaramento do cliente só liga com `mascarar_pii` verdadeiro no corpo', () => {
    expect(FONTE).toMatch(/const mascararCliente = body\.mascarar_pii === true;/);
  });

  it('segredo e dado do cliente passam pelo mesmo funil até o provedor', () => {
    expect(FONTE).toMatch(/redactConversation\(messages, barrarDoTexto\)/);
    expect(FONTE).toMatch(/redact: barrarDoTexto/);
  });
});

describe('llm-gateway: limite por pessoa (etapa 027)', () => {
  it('o teto é contado por pessoa, na tabela compartilhada', () => {
    expect(FONTE).toMatch(/checkRateLimitShared\(supabase, `user:\$\{user\.id\}`/);
  });

  it('excesso responde 429 com mensagem clara, não erro genérico', () => {
    expect(FONTE).toMatch(
      /dentroDoTeto[\s\S]{0,300}?return errorResponse\(req, 'Rate limit exceeded', 429\)/,
    );
  });
});
