/**
 * Executa cenarios de simulacao contra um agente real.
 *
 * `AgentSimulationPage` antes devolvia 5 resultados hardcoded depois de um
 * `setTimeout(1800)` -- a tela prometia "Personas geradas por LLM" e nenhuma
 * chamada de modelo acontecia. Aqui cada persona e uma chamada real ao
 * `llm-gateway`, com o system prompt do agente (o mesmo usado no chat) e uma
 * tarefa de avaliacao que devolve JSON com as metricas da persona.
 */

import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { buildEdgeUrl } from '@/lib/edgeUrl';
import { modeloDaApi } from '@/lib/llmModel';
import { fetchAgentPromptContext } from './agentPromptSimulationService';

export interface SimulationPersona {
  id: string;
  label: string;
  profile: string;
}

export interface SimulationPersonaResult {
  personaId: string;
  personaLabel: string;
  satisfaction: number;
  conversionScore: number;
  messages: number;
  summary: string;
  failed: boolean;
  error?: string;
  /** Modelo que o gateway de fato usou — pode diferir do pedido. */
  model?: string;
}

export const SIMULATION_PERSONAS: SimulationPersona[] = [
  { id: 'cold', label: 'Cliente Frio (Cetico)', profile: 'Chegou sem intencao de compra, desconfia de tudo, faz perguntas duras sobre preco e diferenca.' },
  { id: 'warm', label: 'Cliente Quente (Decidido)', profile: 'Ja comparou concorrentes, quer fechar rapido e so precisa de confirmacao de detalhes.' },
  { id: 'angry', label: 'Reclamante (Bravo)', profile: 'Teve problema com pedido anterior, reclama da demora e quer compensacao.' },
  { id: 'curious', label: 'Curioso (Pesquisando)', profile: 'Coleta informacao sem pressa, compara opcoes e nao tem prazo para decidir.' },
  { id: 'b2b', label: 'Empresa B2B', profile: 'Precisa de volume, condicoes fiscais, contrato e prazo de implantacao.' },
];

function clampScore(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function parseJsonBlock(text: string): Record<string, unknown> | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data } = await supabaseExternal.auth.getSession();
  const token = data.session?.access_token;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string,
  };
}

async function runOnePersona(
  agentSystemPrompt: string,
  objective: string,
  persona: SimulationPersona,
  model: string,
): Promise<SimulationPersonaResult> {
  const headers = await getAuthHeaders();
  const res = await fetch(buildEdgeUrl('llm-gateway'), {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.4,
      max_tokens: 400,
      messages: [
        { role: 'system', content: agentSystemPrompt },
        {
          role: 'user',
          content: [
            `Simule uma conversa com esta persona: ${persona.label}.`,
            `Perfil: ${persona.profile}`,
            `Objetivo da simulacao: ${objective || 'avaliar a qualidade do atendimento'}`,
            'Responda APENAS um JSON com as chaves: satisfaction (0-100), conversionScore (0-100), messages (numero de trocas estimadas), summary (1 frase).',
          ].join('\n'),
        },
      ],
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    return {
      personaId: persona.id,
      personaLabel: persona.label,
      satisfaction: 0,
      conversionScore: 0,
      messages: 0,
      summary: '',
      failed: true,
      error: `llm-gateway ${res.status}${detail ? `: ${detail.slice(0, 120)}` : ''}`,
    };
  }

  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const text =
    (body.choices as Array<{ message?: { content?: string } }> | undefined)?.[0]?.message?.content ??
    (typeof body.content === 'string' ? body.content : '');
  const parsed = parseJsonBlock(text);
  // O gateway pode trocar o modelo pedido: guardamos o que respondeu de fato.
  const modeloUsado = typeof body.model === 'string' ? body.model : undefined;

  if (!parsed) {
    return {
      personaId: persona.id,
      personaLabel: persona.label,
      satisfaction: 0,
      conversionScore: 0,
      messages: 0,
      summary: '',
      failed: true,
      error: 'Resposta do modelo sem JSON valido',
    };
  }

  return {
    personaId: persona.id,
    personaLabel: persona.label,
    satisfaction: clampScore(parsed.satisfaction),
    conversionScore: clampScore(parsed.conversionScore),
    messages: Number(parsed.messages) || 0,
    summary: typeof parsed.summary === 'string' ? parsed.summary : '',
    failed: false,
    model: modeloUsado,
  };
}

export async function runSimulation(
  agentId: string,
  objective: string,
  scenarios: number,
  onProgress?: (done: number) => void,
): Promise<SimulationPersonaResult[]> {
  const ctx = await fetchAgentPromptContext(agentId);
  if (!ctx) throw new Error('Agente nao encontrado');

  const systemPrompt = [
    ctx.systemPrompt,
    `Persona base: ${ctx.persona}`,
    ctx.skills.length ? `Skills disponiveis: ${ctx.skills.map((s) => s.name).join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  // Simular com outro modelo nao diria nada sobre o agente que vai para producao.
  // `modeloDaApi` converte o id de produto do seletor no id que a API aceita.
  const modelDoAgente = modeloDaApi(ctx.model) || 'google/gemini-2.5-flash';

  // Cada persona e executada `scenarios` vezes; para nao disparar centenas de
  // chamadas em paralelo, processamos em lotes de 5.
  const jobs: SimulationPersona[] = [];
  for (let i = 0; i < scenarios; i += 1) {
    jobs.push(SIMULATION_PERSONAS[i % SIMULATION_PERSONAS.length]);
  }

  const results: SimulationPersonaResult[] = [];
  for (let i = 0; i < jobs.length; i += 5) {
    const batch = jobs.slice(i, i + 5);
    const batchResults = await Promise.all(
      batch.map((p) => runOnePersona(systemPrompt, objective, p, modelDoAgente)),
    );
    results.push(...batchResults);
    onProgress?.(results.length);
  }
  return results;
}
