/**
 * Guarda do dono unico: o dado de cliente, fornecedor e transportadora pertence ao
 * Singu; o de produto, ao Promo Gifts. A migration da TAREFA do coordenador manda o
 * DataHub perder as acoes de escrita nesses dois externos. O bloqueio vive no
 * servidor (datahub-query) e na UI; aqui fica o contrato da lista que os dois usam,
 * para que um lado nao saia de sincronia com o outro.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DATAHUB_WRITE_LOCKED_ENTITIES,
  DATAHUB_DELETE_MESSAGE,
  datahubWriteLockOwner,
  datahubWriteLockMessage,
  isDatahubWriteLocked,
} from '@/config/datahub-write-lock';

describe('DataHub nao grava dado de outro sistema', () => {
  it('trava cliente, fornecedor e transportadora no Singu', () => {
    expect(datahubWriteLockOwner('cliente')).toBe('Singu');
    expect(datahubWriteLockOwner('fornecedor')).toBe('Singu');
    expect(datahubWriteLockOwner('transportadora')).toBe('Singu');
  });

  it('trava produto no Promo Gifts', () => {
    expect(datahubWriteLockOwner('produto')).toBe('Promo Gifts');
  });

  it('nao trava as entidades locais do Fator X', () => {
    expect(datahubWriteLockOwner(undefined)).toBeNull();
    expect(datahubWriteLockMessage(undefined)).toBe('');
  });

  it('trava colaborador no Departamento Pessoal e conversa no Zapp', () => {
    expect(datahubWriteLockOwner('colaborador')).toBe('Departamento Pessoal');
    expect(datahubWriteLockOwner('conversa_whatsapp')).toBe('Zapp');
    expect(isDatahubWriteLocked('colaborador')).toBe(true);
    expect(isDatahubWriteLocked('conversa_whatsapp')).toBe(true);
  });

  it('explica a trava nomeando o sistema dono', () => {
    expect(datahubWriteLockMessage('produto')).toContain('Promo Gifts');
    expect(datahubWriteLockMessage('cliente')).toContain('Singu');
    expect(datahubWriteLockMessage('colaborador')).toContain('Departamento Pessoal');
    expect(datahubWriteLockMessage('conversa_whatsapp')).toContain('Zapp');
  });

  it('o espelho do servidor lista exatamente as 6 entidades travadas', () => {
    expect(Object.keys(DATAHUB_WRITE_LOCKED_ENTITIES).sort()).toEqual([
      'cliente',
      'colaborador',
      'conversa_whatsapp',
      'fornecedor',
      'produto',
      'transportadora',
    ]);
  });

  it('a exclusao fisica nao existe em nenhuma entidade', () => {
    // Regra do dono na TAREFA: nenhum delete fisico pelo DataHub. O texto e o
    // mesmo que a UI mostra e que o edge devolve, por isso vive aqui.
    expect(DATAHUB_DELETE_MESSAGE).toContain('não exclui registros');
  });

  it('o edge recusa delete_record para qualquer entidade, com o mesmo texto da UI', () => {
    const fonte = readFileSync(
      join('supabase/functions/datahub-query/index.ts'),
      'utf8',
    );
    const bloco = fonte.slice(
      fonte.indexOf("if (action === 'delete_record')"),
      fonte.indexOf("// ═══ ACTION: summarize_conversation"),
    );
    expect(bloco).toContain('403');
    expect(bloco).toContain(DATAHUB_DELETE_MESSAGE);
    expect(bloco).not.toContain('.delete()');
    expect(bloco).not.toContain("getExternalClient");
  });
});
