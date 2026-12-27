import { checkIdempotency, saveIdempotency } from '../_shared/idempotency.ts';
import {
  authenticateRequest,
  exigirCota,
  RATE_LIMITS,
  getCorsHeaders,
  fetchWithTimeout,
  parseBody,
  validateWorkspaceMembership,
} from '../_shared/mod.ts';
import {
  AI_API_KEY_ENV,
  AI_CHAT_COMPLETIONS_URL,
  AI_CHAT_DEFAULTS,
  registrarConsumoLlm,
  type AiUsage,
} from '../_shared/ai-provider.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { CodeInterpreterExecuteContracts } from '../_shared/contracts.ts';

interface ExecuteBody {
  runtime: 'python' | 'node' | 'deno';
  code: string;
  workspace_id?: string;
  stream?: boolean;
}

interface Resultado {
  stdout: string;
  stderr: string;
  exit_code: number;
  duration_ms: number;
  timed_out?: boolean;
  files?: Array<{ name: string; size: number }>;
}

const MAX_CODE_BYTES = 50_000;
const TIMEOUT_MS = 30_000;
// Execução simulada por LLM (python/node): 45 s, abaixo do limite de 150 s do Supabase.
const SIMULATION_TIMEOUT_MS = 45_000;
const SIMULATION_TIMEOUT_MESSAGE = `A IA do sandbox não respondeu em ${SIMULATION_TIMEOUT_MS / 1000}s (tempo-limite). Tente novamente.`;

function isTimeoutError(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'TimeoutError';
}

/**
 * Executa o código em um subprocesso sem rede nem variáveis de ambiente, encerrado à força no
 * tempo-limite. Um caminho só, com e sem streaming: o do stream não tinha limite e liberava rede.
 */
async function executeDeno(
  code: string,
  aoReceber?: (canal: 'stdout' | 'stderr', trecho: string) => Promise<void>,
): Promise<{
  stdout: string;
  stderr: string;
  exit_code: number;
  duration_ms: number;
  timed_out: boolean;
}> {
  const start = Date.now();
  const tmpFile = await Deno.makeTempFile({ suffix: '.ts' });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Deno.writeTextFile(tmpFile, code);
    const child = new Deno.Command('deno', {
      args: ['run', '--no-prompt', '--allow-read=/tmp', tmpFile],
      stdout: 'piped',
      stderr: 'piped',
    }).spawn();
    let timed_out = false;
    timer = setTimeout(() => {
      timed_out = true;
      try {
        child.kill('SIGKILL');
      } catch (_) {
        /* processo já encerrou */
      }
    }, TIMEOUT_MS);

    const ler = async (canal: 'stdout' | 'stderr') => {
      const decoder = new TextDecoder();
      const reader = child[canal].getReader();
      let texto = '';
      for (;;) {
        const { done, value } = await reader.read();
        const trecho = done ? decoder.decode() : decoder.decode(value, { stream: true });
        texto += trecho;
        if (trecho) await aoReceber?.(canal, trecho);
        if (done) return texto;
      }
    };
    const [stdout, stderr] = await Promise.all([ler('stdout'), ler('stderr')]);
    const { code: exit_code } = await child.status;
    return {
      stdout,
      stderr: timed_out ? `${stderr}\nInterrompido: passou de ${TIMEOUT_MS / 1000}s.`.trim() : stderr,
      exit_code,
      duration_ms: Date.now() - start,
      timed_out,
    };
  } finally {
    clearTimeout(timer);
    await Deno.remove(tmpFile).catch(() => {});
  }
}

async function simulateExecution(
  runtime: string,
  code: string,
  aoConsumir: (usage: AiUsage | null | undefined) => Promise<void>,
): Promise<{
  stdout: string;
  stderr: string;
  exit_code: number;
  duration_ms: number;
  files: Array<{ name: string; size: number }>;
}> {
  const start = Date.now();
  const apiKey = Deno.env.get(AI_API_KEY_ENV);
  if (!apiKey) throw new Error(`${AI_API_KEY_ENV} not configured`);

  const systemPrompt = `Você é um sandbox virtual de execução de ${runtime}. Analise o código estaticamente e retorne APENAS um JSON com os campos:
{
  "stdout": "saída padrão simulada (texto)",
  "stderr": "saída de erro simulada (vazio se sucesso)",
  "exit_code": 0,
  "files": [{"name": "/tmp/exemplo.png", "size": 1234}]
}
Se houver erro de sintaxe óbvio, simule a mensagem de erro real do interpretador. Para imports não disponíveis, retorne ModuleNotFoundError. Seja realista e determinístico.`;

  const onError = (e: unknown) => {
    if (isTimeoutError(e)) {
      console.error(
        `code-interpreter-execute: simulação sem resposta em ${SIMULATION_TIMEOUT_MS / 1000}s`,
      );
      throw new Error(SIMULATION_TIMEOUT_MESSAGE);
    }
    throw e;
  };
  const response = await fetchWithTimeout(AI_CHAT_COMPLETIONS_URL, {
    timeoutMs: SIMULATION_TIMEOUT_MS,
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ...AI_CHAT_DEFAULTS,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Código ${runtime}:\n\`\`\`\n${code}\n\`\`\`` },
      ],
      response_format: { type: 'json_object' },
    }),
  }).catch(onError);

  if (!response.ok) {
    const txt = await response.text().catch(onError);
    throw new Error(`AI gateway error ${response.status}: ${txt}`);
  }

  const data = await response.json().catch(onError);
  await aoConsumir(data.usage);
  const content = data.choices?.[0]?.message?.content || '{}';
  const parsed = JSON.parse(content);

  return {
    stdout: parsed.stdout || '',
    stderr: parsed.stderr || '',
    exit_code: typeof parsed.exit_code === 'number' ? parsed.exit_code : 0,
    files: Array.isArray(parsed.files) ? parsed.files : [],
    duration_ms: Date.now() - start,
  };
}

Deno.serve(handlerComTelemetria('code-interpreter-execute', async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;
    const { user, supabase, supabaseAdmin } = auth;

    const recusa = await exigirCota(
      req,
      supabase,
      { ...RATE_LIMITS.heavy, name: 'code-interpreter-execute' },
      user.id,
    );
    if (recusa) return recusa;

    // Antes: 400 com `{ error: 'Payload inválido', details: fieldErrors }`.
    // Agora é o 422 canônico com `fields[]` campo a campo.
    const { data: parsed, error: validationError } = await parseBody(
      req,
      CodeInterpreterExecuteContracts,
      { defaultVersion: 'v1' },
    );
    if (validationError) return validationError;
    const body = parsed! as ExecuteBody;
    if (new TextEncoder().encode(body.code).length > MAX_CODE_BYTES) {
      return new Response(JSON.stringify({ error: `Code exceeds ${MAX_CODE_BYTES} bytes` }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // A política de `code_executions` recusa linha sem workspace do próprio usuário.
    const workspaceId = body.workspace_id ?? auth.workspaceId;
    if (
      !workspaceId ||
      (workspaceId !== auth.workspaceId &&
        !(await validateWorkspaceMembership(supabaseAdmin, user.id, workspaceId)))
    ) {
      return new Response(JSON.stringify({ error: 'Sem acesso a este workspace' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Idempotência (opt-in via header). Não aplicável ao modo streaming.
    const idemKeyHeader = req.headers.get('Idempotency-Key');
    const idemKey =
      !body.stream && idemKeyHeader ? `code-interpreter:${user.id}:${idemKeyHeader}` : '';
    if (idemKey) {
      // Com o cliente do usuário a RLS recusava a gravação (a linha não leva dono): a chave já
      // carrega o id de quem chamou, então o cliente de serviço não cruza usuários.
      const dup = await checkIdempotency(idemKey, supabaseAdmin);
      if (dup.isDuplicate && dup.response) return dup.response;
    }

    // Python e Node são simulados por IA paga; Deno não gasta.
    if (body.runtime !== 'deno') {
      const { data: budget } = await supabaseAdmin.rpc('check_budget', {
        p_workspace_id: workspaceId,
      });
      if (budget?.configured && !budget.allowed) {
        return new Response(
          JSON.stringify({ error: 'Orçamento do workspace esgotado', reason: budget.reason }),
          { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
    }
    const aoConsumir = (usage: AiUsage | null | undefined) =>
      registrarConsumoLlm(
        supabaseAdmin,
        { caller: 'code-interpreter-execute', workspaceId, userId: user.id },
        AI_CHAT_DEFAULTS.model,
        usage,
      );

    if (body.stream) {
      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();
      const encoder = new TextEncoder();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
      const sendEvent = async (event: string, data: any) => {
        await writer.write(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      // Background task for streaming
      (async () => {
        try {
          const enviarTrecho = (canal: 'stdout' | 'stderr', chunk: string) =>
            sendEvent(canal, { chunk, ts: new Date().toISOString() });
          const simulated = body.runtime !== 'deno';
          let r: Resultado;
          if (simulated) {
            await enviarTrecho(
              'stdout',
              `[${body.runtime}] Simulação por IA: o código é analisado, não executado.\n`,
            );
            r = await simulateExecution(body.runtime, body.code, aoConsumir);
            for (const linha of r.stdout.split('\n')) await enviarTrecho('stdout', linha + '\n');
            if (r.stderr) await enviarTrecho('stderr', r.stderr);
          } else {
            r = await executeDeno(body.code, enviarTrecho);
          }

          const status = r.timed_out ? 'timeout' : r.exit_code === 0 ? 'completed' : 'failed';
          // Memória não é medida em nenhum dos dois caminhos.
          await sendEvent('result', { ...r, status, simulated, memory_mb: null });

          const { error: insertError } = await supabase.from('code_executions').insert({
            user_id: user.id,
            workspace_id: workspaceId,
            runtime: body.runtime,
            code: body.code,
            stdout: r.stdout,
            stderr: r.stderr,
            exit_code: r.exit_code,
            duration_ms: r.duration_ms,
            status,
            simulated,
            files: r.files ?? [],
            memory_mb: null,
          });
          if (insertError) {
            console.error('code-interpreter-execute: execução não gravada:', insertError.message);
          }
        } catch (err) {
          await sendEvent('error', { message: err instanceof Error ? err.message : String(err) });
        } finally {
          await writer.close();
        }
      })();

      return new Response(readable, {
        headers: {
          ...corsHeaders,
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        },
      });
    }

    // Comportamento normal (não streaming)
    let stdout = '',
      stderr = '',
      exit_code = 0,
      duration_ms = 0;
    let files: Array<{ name: string; size: number }> = [];
    let simulated = false;
    let status: 'completed' | 'failed' | 'timeout' = 'completed';
    let error_message: string | null = null;

    try {
      if (body.runtime === 'deno') {
        const r = await executeDeno(body.code);
        stdout = r.stdout;
        stderr = r.stderr;
        exit_code = r.exit_code;
        duration_ms = r.duration_ms;
        if (r.timed_out) status = 'timeout';
        else if (exit_code !== 0) status = 'failed';
      } else {
        simulated = true;
        const r = await simulateExecution(body.runtime, body.code, aoConsumir);
        stdout = r.stdout;
        stderr = r.stderr;
        exit_code = r.exit_code;
        duration_ms = r.duration_ms;
        files = r.files;
        if (exit_code !== 0) status = 'failed';
      }
    } catch (e) {
      status =
        e instanceof Error && e.message === SIMULATION_TIMEOUT_MESSAGE ? 'timeout' : 'failed';
      error_message = e instanceof Error ? e.message : String(e);
      stderr = error_message;
      exit_code = 1;
    }

    const { data: inserted, error: insertError } = await supabase
      .from('code_executions')
      .insert({
        user_id: user.id,
        workspace_id: workspaceId,
        runtime: body.runtime,
        code: body.code,
        stdout,
        stderr,
        exit_code,
        files,
        duration_ms,
        // Não medida: nulo, e a tela mostra traço.
        memory_mb: null,
        status,
        simulated,
        error_message,
      })
      .select()
      .single();

    if (insertError) {
      console.error('code-interpreter-execute insert error:', insertError);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (idemKey) await saveIdempotency(idemKey, 200, inserted, supabaseAdmin);
    return new Response(JSON.stringify(inserted), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error('code-interpreter-execute error:', e);
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}));
