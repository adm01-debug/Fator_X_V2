/**
 * llm-gateway: histórico ia cru para o provedor, o filtro de streaming não fechava o bloco de
 * raciocínio, e chat/Playground não recebiam skills, skillbook nem memória do agente.
 */
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', () => ({ createClient: () => ({}) }));

const FUNCTIONS = join(process.cwd(), 'supabase/functions');
// Caminho em variável: os módulos são Deno e não entram no typecheck do front.
const carregar = (rel: string) => import(/* @vite-ignore */ join(FUNCTIONS, rel));

const filtrar = async (pedacos: string[]) => {
  const { criarFiltroDeBlocos } = await carregar('llm-gateway/utils.ts');
  const filtro = criarFiltroDeBlocos();
  return pedacos.map((p) => filtro.push(p)).join('') + filtro.fim();
};

describe('filtro de streaming', () => {
  it('remove o bloco com a tag partida entre tokens e solta o resto', async () => {
    expect(await filtrar(['<th', 'ink>plano', ' secreto</thi', 'nk>\n\n', 'Olá ', 'mundo'])).toBe(
      'Olá mundo',
    );
  });

  it('não engole "<" que não é tag', async () => {
    expect(await filtrar(['a <', ' b e <', 'b>', ' <'])).toBe('a < b e <b> <');
  });

  it('bloco sem fechamento não vaza', async () => {
    expect(await filtrar(['ok <think>', 'pensando'])).toBe('ok ');
  });
});

describe('chave do workspace', () => {
  it('decodifica o bytea que a RPC devolve como hexa e mantém texto puro', async () => {
    const { segredoEmTexto } = await carregar('_shared/workspaceSecrets.ts');
    expect(segredoEmTexto('\\x736b2d616263')).toBe('sk-abc');
    expect(segredoEmTexto('sk-abc')).toBe('sk-abc');
  });
});

describe('redação do histórico', () => {
  it('redige todas as mensagens menos a de sistema', async () => {
    const { redactConversation } = await carregar('llm-gateway/utils.ts');
    const saida = redactConversation(
      [
        { role: 'system', content: 'contato x' },
        { role: 'user', content: 'x' },
        { role: 'assistant', content: 'x' },
        { role: 'user', content: 'x' },
      ],
      (t: string) => t.replace('x', '[PII]'),
    );
    expect(saida.map((m: { content: string }) => m.content)).toEqual([
      'contato x',
      '[PII]',
      '[PII]',
      '[PII]',
    ]);
  });
});

function clienteFalso(tabelas: Record<string, unknown[]>, lidas: string[] = []) {
  return {
    from(tabela: string) {
      lidas.push(tabela);
      const q: Record<string, unknown> = {
        maybeSingle: async () => ({ data: tabelas[tabela]?.[0] ?? null, error: null }),
        then: (ok: (r: unknown) => unknown) =>
          Promise.resolve({ data: tabelas[tabela] ?? [], error: null }).then(ok),
      };
      for (const m of ['select', 'eq', 'in', 'or', 'order', 'limit']) q[m] = () => q;
      return q;
    },
    rpc: async () => ({ data: tabelas.skillbook ?? [], error: null }),
  };
}

const injetar = async (supa: unknown, agentId?: string) => {
  const { injectAgentContext } = await carregar('llm-gateway/agent-context.ts');
  return injectAgentContext(supa, {
    agentId,
    userId: 'u1',
    messages: [
      { role: 'system', content: 'Você é a Ana.' },
      { role: 'user', content: 'oi' },
    ],
    redact: (t: string) => t.replace('segredo', '[PII]'),
  });
};

describe('contexto do agente', () => {
  it('anexa skills, skillbook e memória ao system prompt', async () => {
    const supa = clienteFalso({
      agents: [{ config: { memory_semantic: true } }],
      agent_installed_skills: [{ skill_id: 's1' }],
      skill_registry: [{ id: 's1', name: 'Orçar' }],
      skillbook: [{ skill_name: 'Confirmar prazo', pattern: 'sempre', confidence: 0.9 }],
      agent_memories: [{ content: 'prefere e-mail segredo' }],
    });
    const [system, user] = await injetar(supa, 'a1');
    expect(system.content).toContain('Você é a Ana.');
    expect(system.content).toContain('Orçar');
    expect(system.content).toContain('Confirmar prazo');
    expect(system.content).toContain('- prefere e-mail [PII]');
    expect(user.content).toBe('oi');
  });

  it('memória desligada no agente não é lida', async () => {
    const lidas: string[] = [];
    const [system] = await injetar(clienteFalso({ agents: [{ config: {} }] }, lidas), 'a1');
    expect(lidas).not.toContain('agent_memories');
    expect(system.content).toBe('Você é a Ana.');
  });

  it('agente que a RLS não mostra não recebe nada (read_skillbook não confere dono)', async () => {
    const supa = clienteFalso({ skillbook: [{ skill_name: 'de outro', confidence: 1 }] });
    const [system] = await injetar(supa, 'alheio');
    expect(system.content).toBe('Você é a Ana.');
  });
});

describe('gateway', () => {
  const gateway = readFileSync(join(FUNCTIONS, 'llm-gateway/index.ts'), 'utf8');

  it('trace sem agente grava agent_id nulo, não o UUID zerado rejeitado pela FK', () => {
    expect(gateway).toMatch(/agent_id: p\.agentId \|\| null,\s+user_id: p\.userId/);
    expect(gateway).not.toContain('00000000-0000-0000-0000-000000000000');
  });

  it('lê a chave do workspace pelo helper único, que confere o acesso e troca para service_role', () => {
    expect(gateway).toContain('workspaceSecrets(supabase, workspaceId, CHAVES_DOS_PROVEDORES)');
    expect(gateway).not.toContain("workspace_secret_value',");
  });

  it('recusas 400/402/403 fecham o trace como erro', () => {
    for (const motivo of [
      'workspace_forbidden',
      'injection_block',
      'toxicity_block',
      'guardrail_block',
      'budget_exceeded',
      'sem_credito',
      'no_provider',
    ]) {
      expect(gateway).toContain(`'${motivo}'`);
    }
  });
});
