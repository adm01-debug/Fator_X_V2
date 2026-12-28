import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { mascararDadoPessoal } from '../_shared/guardrailPatterns.ts';

/** Memória que fala de uma pessoa: só volta para ela mesma. As demais são do agente. */
const PESSOAIS = new Set(['short_term', 'episodic', 'user_profile', 'profile']);
const MAX_MEMORIAS = 8;
const MAX_CANDIDATAS = 200;
const MAX_TEXTO = 600;

interface Memoria {
  content: string | null;
  memory_type: string | null;
  user_id: string | null;
  importance: number | null;
  relevance_score: number | null;
  expires_at: string | null;
}

/** Tipos ligados no cadastro: a lista `memory_types` dos modelos e as chaves `memory_*` do Builder. */
export function tiposDeMemoria(config: Record<string, unknown>): string[] {
  const tipos = new Set<string>(
    Array.isArray(config.memory_types)
      ? config.memory_types.filter((t): t is string => typeof t === 'string')
      : [],
  );
  for (const [chave, tiposDaChave] of Object.entries({
    memory_short_term: ['short_term'],
    memory_episodic: ['episodic'],
    memory_semantic: ['semantic'],
    memory_procedural: ['procedural'],
    memory_profile: ['user_profile', 'profile'],
    memory_shared: ['team', 'shared'],
  })) {
    if (config[chave] === true) tiposDaChave.forEach((t) => tipos.add(t));
  }
  return [...tipos];
}

const palavras = (texto: string) => new Set(texto.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);

/**
 * Memórias do agente que têm a ver com a mensagem, as mais próximas primeiro. Lidas com a chave de
 * serviço: o recorte por workspace, agente e pessoa é feito aqui.
 */
export async function lembrar(
  admin: SupabaseClient,
  p: {
    agentId: string;
    workspaceId: string;
    userId: string;
    mensagem: string;
    tipos: string[];
  },
): Promise<string[]> {
  if (!p.tipos.length) return [];
  const { data, error } = await admin
    .from('agent_memories')
    .select('content, memory_type, user_id, importance, relevance_score, expires_at')
    .eq('workspace_id', p.workspaceId)
    .eq('agent_id', p.agentId)
    .in('memory_type', p.tipos)
    .order('created_at', { ascending: false })
    .limit(MAX_CANDIDATAS);
  if (error) {
    // Sem memória o agente ainda atende; a causa fica no log.
    console.error('[agent-invoke] agent_memories', error.message);
    return [];
  }
  const agora = Date.now();
  const busca = palavras(p.mensagem);
  return ((data ?? []) as Memoria[])
    .filter((m) => m.content && (!m.expires_at || Date.parse(m.expires_at) > agora))
    .filter((m) => !PESSOAIS.has(m.memory_type ?? '') || m.user_id === p.userId)
    .map((m) => ({
      texto: String(m.content).slice(0, MAX_TEXTO),
      acertos: [...palavras(String(m.content))].filter((t) => busca.has(t)).length,
      peso: Number(m.relevance_score ?? m.importance ?? 0),
      // Fato e procedimento valem mesmo sem palavra em comum; conversa antiga só se tocar no assunto.
      fixa: m.memory_type === 'semantic' || m.memory_type === 'procedural',
    }))
    .filter((m) => m.acertos > 0 || m.fixa)
    .sort((a, b) => b.acertos - a.acertos || b.peso - a.peso)
    .slice(0, MAX_MEMORIAS)
    .map((m) => m.texto);
}

/** Guarda a conversa para as próximas sessões da mesma pessoa, se o agente tem memória episódica. */
export async function guardarConversa(
  admin: SupabaseClient,
  p: {
    agentId: string;
    workspaceId: string;
    userId: string;
    sessionId: string;
    mensagem: string;
    resposta: string;
    tipos: string[];
    /** `memory_episodic_config` do Builder: retenção e quem pode escrever. */
    governanca?: { retention_days?: unknown; write_permission?: unknown } | null;
  },
): Promise<boolean> {
  if (!p.tipos.includes('episodic') || p.governanca?.write_permission === 'human_only')
    return false;
  const dias = Number(p.governanca?.retention_days);
  const { error } = await admin.from('agent_memories').insert({
    agent_id: p.agentId,
    workspace_id: p.workspaceId,
    user_id: p.userId,
    memory_type: 'episodic',
    // Mascarado antes do corte, para não sobrar pedaço de número no fim do texto.
    content: `Pedido: ${mascararDadoPessoal(p.mensagem).slice(0, 1000)}\nResposta: ${mascararDadoPessoal(p.resposta).slice(0, 1000)}`,
    source: 'agent-invoke',
    metadata: { session_id: p.sessionId },
    expires_at: dias > 0 ? new Date(Date.now() + dias * 86_400_000).toISOString() : null,
  });
  if (error) console.error('[agent-invoke] memória não gravada', error.message);
  return !error;
}
