/**
 * Etapa 105 — o Hermes está declarado no código e NÃO está provisionado.
 *
 * O achado era: um provedor implementado, documentado e aplicado no deploy, cujo
 * segredo não existe em lugar nenhum. O `if (hermesApiKey)` era tão silencioso que
 * a cadeia de fallback parecia ter um elo que não tinha.
 *
 * Trava três coisas: a URL default tem um dono só, a ausência é registrada, e o elo
 * continua entrando na cadeia quando o segredo existir (a correção não pode matá-lo).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const raiz = process.cwd();
const ler = (rel: string) => readFileSync(join(raiz, rel), 'utf8');

describe('Hermes (etapa 105)', () => {
  it('a URL default do Hermes tem um dono só: _shared/ai-provider.ts', () => {
    const provider = ler('supabase/functions/_shared/ai-provider.ts');
    expect(provider).toContain(
      "export const HERMES_CHAT_COMPLETIONS_URL = 'https://api.hermes.ai/v1/chat/completions';",
    );
    expect(provider).toContain('export const HERMES_API_KEY_ENV');

    const gateway = ler('supabase/functions/llm-gateway/index.ts');
    const openai = ler('supabase/functions/llm-gateway/providers/openai.ts');
    // o literal não pode voltar a aparecer nos dois pontos de uso
    for (const [nome, src] of [
      ['llm-gateway', gateway],
      ['providers/openai', openai],
    ] as const) {
      expect(src, `${nome} repetiu o literal do Hermes`).not.toContain("'https://api.hermes.ai/v1");
      expect(src, `${nome} não usa a constante`).toContain('HERMES_CHAT_COMPLETIONS_URL');
      expect(src, `${nome} ainda monta a URL por conta própria`).not.toContain(
        "HERMES_BASE_URL') || 'https",
      );
    }
  });

  it('a ausência do segredo deixa de ser silenciosa', () => {
    const gateway = ler('supabase/functions/llm-gateway/index.ts');
    expect(gateway).toContain('provider_not_configured');
    expect(gateway).toContain('hermesMissingNoted');
    // o aviso é único por instância: sem isso vira ruído em toda requisição
    expect(gateway).toMatch(/else if \(!hermesMissingNoted\)/);
  });

  it('o elo continua na cadeia quando o segredo existir', () => {
    const gateway = ler('supabase/functions/llm-gateway/index.ts');
    expect(gateway).toMatch(/const hermesApiKey = Deno\.env\.get\(HERMES_API_KEY_ENV\);/);
    expect(gateway).toMatch(
      /provider: 'hermes',\s*\n\s*model: aiModel\(requestedModel\),\s*\n\s*priority: 6,/,
    );
  });

  it('.env.example diz que as duas variáveis existem e estão vazias de propósito', () => {
    const env = ler('.env.example');
    expect(env).toMatch(/HERMES_API_KEY=\s*$/m);
    expect(env).toContain('etapa 105');
  });
});
