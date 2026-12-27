/** Memória persistente como ferramenta do agente, pela edge `memory-tools` e com a sessão do usuário. */
import type { ContextoDeNegocio, FerramentaDeNegocio } from './ferramentas.ts';

const TIPOS = 'episodic, semantic, procedural, user_profile or team';

export function ferramentasDeMemoria(
  agentId: string | null,
  chamarEdge: ContextoDeNegocio['chamarEdge'],
): FerramentaDeNegocio[] {
  const usar = async (tool: string, params: Record<string, unknown>) => {
    const resp = await chamarEdge('memory-tools', {
      tool,
      params,
      ...(agentId && { agent_id: agentId }),
    });
    const corpo = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resp.ok) throw new Error(String(corpo.error ?? `memory-tools respondeu ${resp.status}`));
    return corpo;
  };

  return [
    {
      name: 'memory_save',
      description:
        'Save a fact, preference or rule to long-term memory so future conversations can use it. Save only what was actually said or verified.',
      parameters: {
        content: { type: 'string', description: 'What to remember', required: true },
        memory_type: { type: 'string', description: `${TIPOS}. Default semantic` },
      },
      execute: async (p) => {
        const { memory_id } = await usar('memory_save', {
          content: p.content,
          memory_type: p.memory_type || 'semantic',
        });
        return JSON.stringify({ saved: true, memory_id });
      },
    },
    {
      name: 'memory_search',
      description: 'Search long-term memory by text before asking the user something again.',
      parameters: {
        query: { type: 'string', description: 'Words to look for', required: true },
        memory_type: { type: 'string', description: `Optional: ${TIPOS}` },
      },
      execute: async (p) => {
        const { memories } = await usar('memory_search', {
          query: p.query,
          limit: 10,
          ...(p.memory_type ? { memory_type: p.memory_type } : {}),
        });
        const achadas = (memories ?? []) as Array<{ content: string; memory_type: string }>;
        return JSON.stringify(
          achadas.map(({ content, memory_type }) => ({ content, memory_type })),
        );
      },
    },
  ];
}
