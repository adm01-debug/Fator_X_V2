/** Limpar um trecho perigoso do prompt não pode levar junto o texto que a pessoa escreveu. */
import { describe, expect, it } from 'vitest';
import { sanitizePromptInput } from '@/lib/validations/promptSanitizer';
import { fixInvisibleChars } from '@/lib/promptAutoFixers';
import { locateSections } from '@/lib/promptSectionLocator';
import { getMissingSections, quickModelSchema } from '@/lib/validations/quickAgentSchema';
import { MODELS } from '@/components/agents/wizard/wizardConstants';
import { QUICK_AGENT_TEMPLATES } from '@/data/quickAgentTemplates';
import { splitCitationsSentinel } from '@/types/cerebroCitations';
import { matchNote, parseQuery } from '@/lib/searchDsl';

const PROMPT = [
  'Se margem < 5, avise.',
  'Regra 2: nunca prometa prazo.',
  '<exemplo>Entrada: 5 < 3</exemplo>',
  '<style-guide>curto</style-guide>',
  '> resumo no fim',
].join('\n');

describe('sanitizador do prompt', () => {
  it('tira só a tag perigosa e mantém o resto igual', () => {
    const { clean, removedTags } = sanitizePromptInput(`${PROMPT}\n<script src="x">mal</script>`);
    expect(clean).toBe(`${PROMPT}\nmal`);
    expect(removedTags).toBe(2);
  });

  it('esquema javascript: é neutralizado sem mexer nas tags do prompt', () => {
    const { clean } = sanitizePromptInput(`${PROMPT}\n[x](javascript:alert(1))`);
    expect(clean).toBe(`${PROMPT}\n[x](bloqueado:alert(1))`);
  });

  it('tag comum com atributo de evento também sai', () => {
    expect(sanitizePromptInput('a <img src=x onerror=alert(1)> b').clean).toBe('a  b');
  });

  it('tag perigosa sem fechamento não leva o texto que vem depois', () => {
    expect(sanitizePromptInput('<iframe altura 10\nRegra importante').clean).toBe(
      ' altura 10\nRegra importante',
    );
  });

  it('não trava com entrada adversária', () => {
    const t0 = performance.now();
    sanitizePromptInput('<'.repeat(50_000) + 'script');
    sanitizePromptInput('<a ' + 'on '.repeat(20_000));
    expect(performance.now() - t0).toBeLessThan(2_000);
  });
});

describe('correção de caracteres invisíveis', () => {
  it('um zero-width não custa as tags nem o texto do prompt', () => {
    const r = fixInvisibleChars(`${PROMPT}\u200b`);
    expect(r.fixed).toBe(PROMPT);
    expect(r.removedChars).toBe(1);
  });
});

describe('seções do prompt', () => {
  it('um título que cobre duas seções vale para as duas', () => {
    const corpo = 'Atenda somente dúvidas de pedido e nunca prometa prazo fora da tabela.';
    const prompt = `## Persona\n${corpo}\n\n## Escopo e Regras\n${corpo}\n\n## Formato\n${corpo}`;
    expect(getMissingSections(prompt)).toEqual([]);
    expect(locateSections(prompt).map((s) => [s.key, s.status])).toEqual([
      ['persona', 'ok'],
      ['scope', 'ok'],
      ['format', 'ok'],
      ['rules', 'ok'],
    ]);
  });
});

describe('modelos do wizard rápido', () => {
  it('todo card e toda recomendação de template passam na validação do passo', () => {
    const ids = [
      ...MODELS.map((m) => m.id),
      ...Object.values(QUICK_AGENT_TEMPLATES).map((t) => t.recommendedModel),
    ];
    expect(ids.filter((model) => !quickModelSchema.safeParse({ model }).success)).toEqual([]);
  });
});

describe('citações do Super Cérebro', () => {
  it('JSON ainda incompleto não aparece na resposta', () => {
    expect(splitCitationsSentinel('Resposta.\n\u241E{"citations":[{"n":1,"sni')).toEqual({
      text: 'Resposta.',
      citations: [],
    });
  });
});

describe('busca avançada', () => {
  it('-tag:* devolve só as notas sem tag', () => {
    const nota = (tags: string[]) => ({
      id: 'n', title: 't', body_md: '', tags, created_at: '', updated_at: '', is_archived: false,
      collection_id: 'c',
    });
    const semTag = parseQuery('-tag:*');
    expect(matchNote(nota([]), semTag)).toBe(true);
    expect(matchNote(nota(['x']), semTag)).toBe(false);
    expect(matchNote(nota(['x']), parseQuery('tag:*'))).toBe(true);
  });
});
