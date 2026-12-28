// Replay Fork Executor — replays an execution from a chosen step,
// optionally with overridden input, by calling the original agent again.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  parseBody,
} from '../_shared/mod.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { ReplayForkExecuteContracts } from '../_shared/contracts.ts';

import { getCorsHeaders } from '../_shared/cors.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { configDoAgente } from '../_shared/agentConfig.ts';

interface Snapshot {
  step_index: number;
  decision_type: string;
  decision_rationale: string;
  state_before: unknown;
  state_after: unknown;
  input_hash: string;
  output_hash: string;
  chain_hash: string;
  previous_hash: string;
}

/** Contexto máximo enviado ao modelo: a execução inteira pode ter centenas de passos. */
const CONTEXTO_MAX = 12_000;

const emTexto = (valor: unknown): string =>
  typeof valor === 'string' ? valor : JSON.stringify(valor ?? null);

class ForkNaoExecutado extends Error {}

/**
 * Executa o agente de verdade a partir do passo escolhido: o que ele já tinha decidido entra como
 * contexto e a entrada nova (ou o estado daquele passo) como mensagem. Temperatura 0 para a repetição
 * ser comparável; o modelo não garante resposta idêntica. Sem ferramentas: repetir um passo que
 * mandou mensagem ou gravou no CRM faria a ação de novo.
 */
async function runForkedExecution(
  supabase: SupabaseClient,
  authHeader: string,
  fork: { parent_agent_id: string | null; workspace_id: string | null; override_input: unknown },
  baseSnapshots: Snapshot[],
): Promise<{ step: Snapshot; output: string; cost_usd: number; duration_ms: number }> {
  const start = Date.now();
  if (!/^[0-9a-f-]{36}$/i.test(fork.parent_agent_id ?? '')) {
    throw new ForkNaoExecutado('A execução original não diz qual agente rodou');
  }
  const { data: agent, error } = await supabase
    .from('agents')
    .select('id, name, model, workspace_id, config')
    .eq('id', fork.parent_agent_id)
    .maybeSingle();
  if (error) throw error;
  if (!agent) throw new ForkNaoExecutado('O agente da execução original não existe mais');

  const config = configDoAgente(agent.config) as { system_prompt?: string; model?: string };
  const ultimo = baseSnapshots[baseSnapshots.length - 1];
  const entrada = emTexto(fork.override_input ?? ultimo?.state_before);
  const historico = baseSnapshots
    .map((s) => `Passo ${s.step_index} (${s.decision_type}): ${s.decision_rationale}\n${emTexto(s.state_after)}`)
    .join('\n\n')
    .slice(-CONTEXTO_MAX);

  const resp = await fetchWithTimeout(`${requireEnv('SUPABASE_URL')}/functions/v1/llm-gateway`, {
    timeoutMs: 90_000,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
      apikey: requireEnv('SUPABASE_ANON_KEY'),
      'x-caller-function': 'replay-fork-execute',
    },
    body: JSON.stringify({
      model: config.model || agent.model || 'gpt-4o',
      messages: [
        {
          role: 'system',
          content: `${config.system_prompt || `Você é ${agent.name}.`}\n\nEsta é a retomada de uma execução anterior. O que você já decidiu até aqui:\n${historico || '(nada)'}`,
        },
        { role: 'user', content: entrada.slice(0, CONTEXTO_MAX) },
      ],
      temperature: 0,
      agent_id: agent.id,
      ...((agent.workspace_id ?? fork.workspace_id) && {
        workspace_id: agent.workspace_id ?? fork.workspace_id,
      }),
    }),
  });
  const corpo = await resp.json().catch(() => null);
  if (!resp.ok) {
    throw new ForkNaoExecutado(
      resp.status === 402
        ? 'Orçamento de IA do workspace esgotado'
        : `O modelo recusou a execução (${resp.status}): ${emTexto(corpo?.error).slice(0, 200)}`,
    );
  }
  const output = String(corpo?.content ?? '').trim();
  if (!output) throw new ForkNaoExecutado('O modelo não devolveu resposta');

  const previousHash = ultimo?.chain_hash ?? '0'.repeat(64);
  const inputHash = await sha256(entrada);
  const outputHash = await sha256(output);
  return {
    step: {
      step_index: (ultimo?.step_index ?? -1) + 1,
      decision_type: 'complete',
      decision_rationale: `${agent.name} respondeu a partir do passo ${ultimo?.step_index ?? 0}`,
      state_before: { forked: true, input: fork.override_input ?? ultimo?.state_before ?? null },
      state_after: { forked: true, output, model: corpo?.model ?? null },
      input_hash: inputHash,
      output_hash: outputHash,
      chain_hash: await sha256(`${previousHash}${inputHash}${outputHash}`),
      previous_hash: previousHash,
    },
    output,
    cost_usd: Number(corpo?.cost_usd) || 0,
    duration_ms: Date.now() - start,
  };
}

async function sha256(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(handlerComTelemetria('replay-fork-execute', async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const identifier = getRateLimitIdentifier(req);
  const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
  if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return new Response(JSON.stringify({ error: 'Invalid token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Antes: 400 com { error: 'Payload inválido', details: fieldErrors } (e um 400
    // 'fork_id required' inalcançável, já que o schema exigia o campo). Agora é o
    // 422 canônico { error, code, message, fields[] }.
    const { data: parsed, error: validationError } = await parseBody(
      req,
      ReplayForkExecuteContracts,
      { defaultVersion: 'v1' },
    );
    if (validationError) return validationError;
    const body = parsed!;

    // Load the fork record
    const { data: fork, error: forkErr } = await supabase
      .from('replay_forks')
      .select('*')
      .eq('id', body.fork_id)
      .eq('user_id', user.id)
      .maybeSingle();

    if (forkErr || !fork) {
      return new Response(JSON.stringify({ error: 'Fork not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Mark running. Só quem tira do estado parado executa: dois cliques pagariam duas chamadas.
    const { data: assumido, error: assumirErr } = await supabase
      .from('replay_forks')
      .update({ status: 'running', error_message: null })
      .eq('id', fork.id)
      .neq('status', 'running')
      .select('id');
    if (assumirErr) throw assumirErr;
    if (!assumido?.length) {
      return new Response(JSON.stringify({ error: 'Este fork já está em execução' }), {
        status: 409,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const baseSnapshot = (fork.state_snapshot as Snapshot[]) ?? [];
    let result: Awaited<ReturnType<typeof runForkedExecution>>;
    try {
      result = await runForkedExecution(supabase, authHeader, fork, baseSnapshot);
    } catch (err) {
      const motivo =
        err instanceof ForkNaoExecutado ? err.message : 'Falha ao executar o agente. Tente de novo.';
      if (!(err instanceof ForkNaoExecutado)) console.error('[replay-fork-execute]', err);
      await supabase
        .from('replay_forks')
        .update({
          status: 'failed',
          error_message: motivo,
          completed_at: new Date().toISOString(),
        })
        .eq('id', fork.id);
      // 200 com `success: false`: em outro status o supabase-js descarta o motivo.
      return new Response(JSON.stringify({ success: false, error: motivo }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const newExecutionId = `fork-${fork.id.slice(0, 8)}-${Date.now()}`;

    const { error: gravarErr } = await supabase
      .from('replay_forks')
      .update({
        status: 'completed',
        new_execution_id: newExecutionId,
        total_steps: baseSnapshot.length + 1,
        duration_ms: result.duration_ms,
        cost_usd: result.cost_usd,
        result: { steps: [result.step], summary: result.output.slice(0, 500) },
        completed_at: new Date().toISOString(),
      })
      .eq('id', fork.id);
    if (gravarErr) throw gravarErr;

    return new Response(
      JSON.stringify({
        success: true,
        new_execution_id: newExecutionId,
        total_steps: baseSnapshot.length + 1,
        cost_usd: result.cost_usd,
        duration_ms: result.duration_ms,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    console.error('[replay-fork-execute]', err);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    );
  }
}));
