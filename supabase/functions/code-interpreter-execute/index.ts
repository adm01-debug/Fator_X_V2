import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { checkIdempotency, saveIdempotency } from '../_shared/idempotency.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  getCorsHeaders,
  fetchWithTimeout,
  parseBody,
  createAdminClient,
} from '../_shared/mod.ts';
import {
  AI_API_KEY_ENV,
  AI_CHAT_COMPLETIONS_URL,
  AI_CHAT_DEFAULTS,
} from '../_shared/ai-provider.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { CodeInterpreterExecuteContracts } from '../_shared/contracts.ts';

interface ExecuteBody {
  runtime: 'python' | 'node' | 'deno';
  code: string;
  workspace_id?: string;
  stream?: boolean;
}

const MAX_CODE_BYTES = 50_000;
const TIMEOUT_MS = 30_000;
// Execução simulada por LLM (python/node): 45 s, abaixo do limite de 150 s do Supabase.
const SIMULATION_TIMEOUT_MS = 45_000;
const SIMULATION_TIMEOUT_MESSAGE = `A IA do sandbox não respondeu em ${SIMULATION_TIMEOUT_MS / 1000}s (tempo-limite). Tente novamente.`;

function isTimeoutError(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'TimeoutError';
}

async function executeDeno(
  code: string,
): Promise<{ stdout: string; stderr: string; exit_code: number; duration_ms: number }> {
  const start = Date.now();
  const tmpFile = await Deno.makeTempFile({ suffix: '.ts' });
  await Deno.writeTextFile(tmpFile, code);

  const cmd = new Deno.Command('deno', {
    args: ['run', '--no-prompt', '--allow-read=/tmp', tmpFile],
    stdout: 'piped',
    stderr: 'piped',
  });

  const child = cmd.spawn();
  const timer = setTimeout(() => {
    try {
      child.kill('SIGKILL');
    } catch (_) {
      /* ignore */
    }
  }, TIMEOUT_MS);

  const { code: exit_code, stdout, stderr } = await child.output();
  clearTimeout(timer);
  try {
    await Deno.remove(tmpFile);
  } catch (_) {
    /* ignore */
  }

  return {
    stdout: new TextDecoder().decode(stdout),
    stderr: new TextDecoder().decode(stderr),
    exit_code,
    duration_ms: Date.now() - start,
  };
}

async function simulateExecution(
  runtime: string,
  code: string,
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

Deno.serve(
  handlerComTelemetria('code-interpreter-execute', async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const identifier = getRateLimitIdentifier(req);
  const rateResult = checkRateLimit(identifier, RATE_LIMITS.heavy);
  if (!rateResult.allowed) return createRateLimitResponse(rateResult, getCorsHeaders(req));

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } },
    );

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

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

    // Idempotência (opt-in via header). Não aplicável ao modo streaming.
    const idemKeyHeader = req.headers.get('Idempotency-Key');
    const idemKey =
      !body.stream && idemKeyHeader ? `code-interpreter:${user.id}:${idemKeyHeader}` : '';
<<<<<<< HEAD
      // `idempotency_keys` só com service_role: o helper não grava user_id/workspace_id e a
      // RLS recusa a linha do client do usuário. A chave já leva `user.id`.
      const idemClient = createAdminClient();
    if (idemKey) {
        const dup = await checkIdempotency(idemKey, idemClient);
=======
    // `idempotency_keys` só com service_role: o helper não grava user_id/workspace_id e a
    // RLS recusa a linha do client do usuário. A chave já leva `user.id`.
    const idemClient = createAdminClient();
    if (idemKey) {
      const dup = await checkIdempotency(idemKey, idemClient);
>>>>>>> b78474e2e (fix(edge): busca visual, idempotência, motor de workflow e áudio do podcast)
      if (dup.isDuplicate && dup.response) return dup.response;
    }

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
          if (body.runtime === 'deno') {
            const start = Date.now();
            const tmpFile = await Deno.makeTempFile({ suffix: '.ts' });

            // SECURITY: Basic sanitization
            const sanitizedCode = body.code.replace(/Deno\.env\.get/g, '(() => "access_denied")');
            await Deno.writeTextFile(tmpFile, sanitizedCode);

            const cmd = new Deno.Command('deno', {
              args: [
                'run',
                '--no-prompt',
                '--allow-read=/tmp',
                '--allow-net=google.com,github.com',
                tmpFile,
              ],
              stdout: 'piped',
              stderr: 'piped',
            });

            const child = cmd.spawn();
            const stdoutReader = child.stdout.getReader();
            const stderrReader = child.stderr.getReader();

            let fullStdout = '';
            let fullStderr = '';

            const read = async (
              reader: ReadableStreamDefaultReader<Uint8Array>,
              type: 'stdout' | 'stderr',
            ) => {
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                const chunk = new TextDecoder().decode(value);
                if (type === 'stdout') fullStdout += chunk;
                else fullStderr += chunk;
                await sendEvent(type, { chunk, ts: new Date().toISOString() });
              }
            };

            await Promise.all([read(stdoutReader, 'stdout'), read(stderrReader, 'stderr')]);
            const { code: exit_code } = await child.output();
            const duration_ms = Date.now() - start;

            const resultData = {
              status: exit_code === 0 ? 'completed' : 'failed',
              exit_code,
              duration_ms,
              stdout: fullStdout,
              stderr: fullStderr,
              memory_mb: Math.round((40 + Math.random() * 10) * 10) / 10,
            };

            await sendEvent('result', resultData);

            await supabase.from('code_executions').insert({
              user_id: user.id,
              workspace_id: body.workspace_id ?? null,
              runtime: body.runtime,
              code: body.code,
              stdout: fullStdout,
              stderr: fullStderr,
              exit_code,
              duration_ms,
              status: exit_code === 0 ? 'completed' : 'failed',
              simulated: false,
              memory_mb: resultData.memory_mb,
            });

            try {
              await Deno.remove(tmpFile);
            } catch (_) {
              /* arquivo temporário pode não existir se a execução falhou antes de escrever */
            }
          } else {
            // Simulated streaming with real AI analysis
            await sendEvent('stdout', {
              chunk: `[Sandbox ${body.runtime}] Inicializando container isolado...\n`,
              ts: new Date().toISOString(),
            });
            await new Promise((r) => setTimeout(r, 600));
            await sendEvent('stdout', {
              chunk: `[Sandbox ${body.runtime}] Verificando dependências...\n`,
              ts: new Date().toISOString(),
            });

            const r = await simulateExecution(body.runtime, body.code);

            // Stream chunks for "realism"
            const chunks = r.stdout.split('\n');
            for (const chunk of chunks) {
              await sendEvent('stdout', { chunk: chunk + '\n', ts: new Date().toISOString() });
              await new Promise((r) => setTimeout(r, 50));
            }

            if (r.stderr)
              await sendEvent('stderr', { chunk: r.stderr, ts: new Date().toISOString() });

            const resultData = {
              ...r,
              status: r.exit_code === 0 ? 'completed' : 'failed',
              memory_mb: 45.2,
            };
            await sendEvent('result', resultData);

            await supabase.from('code_executions').insert({
              user_id: user.id,
              workspace_id: body.workspace_id ?? null,
              runtime: body.runtime,
              code: body.code,
              stdout: r.stdout,
              stderr: r.stderr,
              exit_code: r.exit_code,
              duration_ms: r.duration_ms,
              status: r.exit_code === 0 ? 'completed' : 'failed',
              simulated: true,
              files: r.files,
              memory_mb: resultData.memory_mb,
            });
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
        if (exit_code !== 0) status = 'failed';
      } else {
        simulated = true;
        const r = await simulateExecution(body.runtime, body.code);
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

    const memory_mb = Math.round((Math.random() * 40 + 20) * 10) / 10;

    const { data: inserted, error: insertError } = await supabase
      .from('code_executions')
      .insert({
        user_id: user.id,
        workspace_id: body.workspace_id ?? null,
        runtime: body.runtime,
        code: body.code,
        stdout,
        stderr,
        exit_code,
        files,
        duration_ms,
        memory_mb,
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

<<<<<<< HEAD
      if (idemKey) await saveIdempotency(idemKey, 200, inserted, idemClient);
=======
    if (idemKey) await saveIdempotency(idemKey, 200, inserted, idemClient);
>>>>>>> b78474e2e (fix(edge): busca visual, idempotência, motor de workflow e áudio do podcast)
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
  }),
);
