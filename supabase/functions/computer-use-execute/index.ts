import 'https://deno.land/x/xhr@0.1.0/mod.ts';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  authenticateRequest,
  getCorsHeaders,
  handleCorsPreflight,
  getRateLimitIdentifier,
  checkRateLimit,
  createRateLimitResponse,
  RATE_LIMITS,
  parseBody,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { ComputerUseExecuteContracts } from '../_shared/contracts.ts';

serve(handlerComTelemetria('computer-use-execute', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  const corsHeaders = getCorsHeaders(req);
  const jsonHeaders = { ...corsHeaders, 'Content-Type': 'application/json' };

  // Só pessoa logada: a tela é o único chamador, e a chave de serviço não vale como sessão.
  const auth = await authenticateRequest(req);
  if (auth.error) return auth.error;

  // Etapa 203: cada chamada dispara trabalho de navegador — sem freio, um laco
  // no front vira gasto descontrolado. Preset `heavy` (5/min).
  // ATENCAO: o limitador guarda estado na memoria do isolate (rate-limiter.ts:40),
  // logo e por isolate ate as etapas 093-094. A autenticacao e o controle
  // principal; este e o secundario. Com JWT desligado cai para o IP.
  const rateCheck = checkRateLimit(getRateLimitIdentifier(req, auth.user.id), RATE_LIMITS.heavy);
  if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, jsonHeaders);

  const isStream = req.headers.get('accept') === 'text/event-stream';
  if (!isStream) {
    return new Response(JSON.stringify({ error: 'SSE required' }), {
      status: 400,
      headers: jsonHeaders,
    });
  }

  // Antes: o mesmo 422 (`Validation failed` / `VALIDATION_ERROR` / `fields[]`),
  // só que montado à mão aqui dentro. O corpo validado não é usado pelo handler.
  const { error: validationError } = await parseBody(req, ComputerUseExecuteContracts, {
    defaultVersion: 'v1',
  });
  if (validationError) return validationError;

  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  const send = async (type: string, data: Record<string, any> | string) => {
    // O erro vai como texto, que é o que a tela lê; o resto leva a marca de simulação.
    const corpo = typeof data === 'string' ? data : { ...data, simulated: true };
    await writer.write(encoder.encode(`data: ${JSON.stringify({ type, data: corpo })}\n\n`));
  };

  (async () => {
    try {
      // Roteiro fixo: não há navegador aqui, e cada texto diz isso. A foto de banco de imagens que
      // fazia as vezes de captura de tela saiu.
      await send('status', {
        message: 'SIMULAÇÃO: nenhum navegador é aberto e a sua tarefa não é executada.',
        stage: 'init',
      });
      await new Promise((r) => setTimeout(r, 1500));

      const steps = [
        {
          thought: 'Preciso acessar a página de login para prosseguir.',
          action: 'navigate',
          params: { url: 'https://demo.nexus.app/login' },
          coord: null,
        },
        {
          thought: 'Identifiquei o campo de email. Vou digitar o usuário.',
          action: 'type',
          params: { text: 'admin@nexus.ai' },
          coord: { x: 450, y: 320 },
        },
        {
          thought: 'Agora o campo de senha.',
          action: 'type',
          params: { text: '********' },
          coord: { x: 450, y: 380 },
        },
        {
          thought: 'Clicando no botão de entrar.',
          action: 'click',
          params: {},
          coord: { x: 520, y: 450 },
        },
        {
          thought: 'Sucesso. Agora vou extrair o relatório solicitado.',
          action: 'screenshot',
          params: {},
          coord: null,
        },
      ];

      for (const step of steps) {
        await send('thought', { text: `[Simulação] ${step.thought}` });
        await new Promise((r) => setTimeout(r, 800));

        await send('action', {
          type: step.action,
          params: step.params,
          coord: step.coord,
          ts: new Date().toISOString(),
        });

        if (step.action === 'click' || step.action === 'type') {
          await new Promise((r) => setTimeout(r, 1200));
        } else {
          await new Promise((r) => setTimeout(r, 1500));
        }
      }

      await send('final', {
        result: 'Demonstração encerrada. Nenhuma ação foi executada em site algum.',
      });
      await writer.close();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    } catch (err: any) {
      await send('error', err.message);
      await writer.close();
    }
  })();

  return new Response(readable, {
    headers: { ...corsHeaders, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
  });
}));
