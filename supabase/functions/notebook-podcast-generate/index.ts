/**
 * notebook-podcast-generate
 *
 * Gera podcast (roteiro + TTS) a partir do conteúdo de um notebook do Super Cérebro.
 *
 * Fluxo:
 *  1. Autentica usuário e valida membership no workspace do notebook.
 *  2. Coleta notas + snippets de documentos do notebook (limite 40 fontes).
 *  3. Calcula content_hash SHA-256 — se `?force=false` e já existe podcast ready com o mesmo hash, retorna cache.
 *  4. Cria row `status=generating`, chama o DeepSeek para gerar roteiro PT-BR (~5min de leitura).
 *  5. Chama OpenAI TTS (via OpenRouter /audio/speech) em blocos cortados por parágrafo, concatena em MP3, faz upload no bucket `knowledge-uploads/podcasts/`.
 *  6. Atualiza row com `audio_url` + `duration_seconds` + `status=ready`.
 *  7. Suporta cancelamento cooperativo via `cancel_requested=true` entre chunks.
 *
 * Segurança:
 *  - CORS dinâmico universal.
 *  - JWT verificado; RLS na tabela impõe workspace membership adicional.
 *  - Rate limit: 1 geração em andamento por usuário/notebook (checa `status IN (queued,generating)`).
 *
 * Custo:
 *  - LLM < $0.01/podcast (DeepSeek Flash).
 *  - TTS ~ $0.15/podcast (5min * $0.03/min).
 */
import 'https://deno.land/std@0.224.0/dotenv/load.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  checkRateLimit,
  createRateLimitResponse,
  getCorsHeaders,
  getRateLimitIdentifier,
  RATE_LIMITS,
  sharedRateLimitResponse,
  requireEnv,
  fetchWithTimeout,
  parseBody,
} from '../_shared/mod.ts';
import { NotebookPodcastGenerateContracts } from '../_shared/contracts.ts';
import {
  AI_API_KEY_ENV,
  AI_CHAT_COMPLETIONS_URL,
  AI_CHAT_DEFAULTS,
  AI_CHAT_MODEL,
  OPENROUTER_API_KEY_ENV,
  OPENROUTER_BASE_URL,
  registrarConsumoLlm,
} from '../_shared/ai-provider.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { coletarCorpus, type LeitorCorpus } from './corpus.ts';
import { dividirRoteiro } from './roteiro.ts';
import { duracaoDoMp3 } from './duracao.ts';

// Tempos-limite somam 130 s, abaixo dos 150 s em que o Supabase derruba a requisição:
// assim o podcast é marcado como `failed` com motivo claro em vez de ficar `generating`.
const SCRIPT_TIMEOUT_MS = 50_000; // roteiro (LLM)
const TTS_TIMEOUT_MS = 80_000; // áudio, somando todas as tentativas
/** Blocos narrados ao mesmo tempo; entre um grupo e outro o cancelamento é conferido. */
const VOZES_EM_PARALELO = 3;
/** Geração que passou disto morreu no meio (a edge cai antes): não segura a próxima. */
const GERACAO_ABANDONADA_MS = 5 * 60_000;

const SUPABASE_URL = requireEnv('SUPABASE_URL');
const SERVICE_KEY = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
const AI_API_KEY = requireEnv(AI_API_KEY_ENV); // roteiro
const OPENROUTER_API_KEY = requireEnv(OPENROUTER_API_KEY_ENV); // voz (o DeepSeek não tem TTS em português)

async function sha256(text: string): Promise<string> {
  const buf = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(
  handlerComTelemetria('notebook-podcast-generate', async (req) => {
    const corsHeaders = getCorsHeaders(req);
    const identifier = getRateLimitIdentifier(req);
    const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
    if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);

    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), {
        status: 405,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!OPENROUTER_API_KEY) {
      return new Response(JSON.stringify({ error: 'OPENROUTER_API_KEY não configurado' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const authHeader = req.headers.get('Authorization') ?? '';
    const jwt = authHeader.replace('Bearer ', '');
    if (!jwt) {
      return new Response(JSON.stringify({ error: 'Não autenticado' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Antes: 400 com `{ error: <flatten() do zod> }` e o CORS próprio desta edge.
    // `allowEmptyBody` mantém o comportamento antigo (corpo vazio virava `{}`), agora
    // caindo no 422 com `notebook_id` listado em vez de um 400 opaco.
    const { data: parsed, error: validationError } = await parseBody(
      req,
      NotebookPodcastGenerateContracts,
      { defaultVersion: 'v1', errorHeaders: corsHeaders, allowEmptyBody: true },
    );
    if (validationError) return validationError;

    const { notebook_id, voice, force } = parsed!;
    const admin = createClient(SUPABASE_URL, SERVICE_KEY);
    const userClient = createClient(SUPABASE_URL, SERVICE_KEY, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    });

    const { data: userRes } = await userClient.auth.getUser();
    const user = userRes?.user;
    if (!user) {
      return new Response(JSON.stringify({ error: 'Sessão inválida' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // A cota acima vale por instância; esta soma todas, porque cada chamada é paga.
    const semCota = await sharedRateLimitResponse(
      admin,
      user.id,
      'notebook-podcast-generate',
      RATE_LIMITS.heavy,
      corsHeaders,
    );
    if (semCota) return semCota;

    // Descobre workspace via collection (notebook)
    const { data: notebook, error: nbErr } = await admin
      .from('collections')
      .select('id, name, workspace_id, user_id')
      .eq('id', notebook_id)
      .maybeSingle();
    if (nbErr || !notebook) {
      return new Response(JSON.stringify({ error: 'Notebook não encontrado' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Notebook antigo não tem workspace: vale só para o dono dele, no workspace dessa pessoa.
    const filiacoes = admin
      .from('workspace_members')
      .select('workspace_id')
      .eq('user_id', user.id)
      .order('invited_at', { ascending: true, nullsFirst: true })
      .order('id', { ascending: true })
      .limit(1);
    const { data: membership } =
      notebook.workspace_id || notebook.user_id !== user.id
        ? await filiacoes.eq('workspace_id', notebook.workspace_id).maybeSingle()
        : await filiacoes.maybeSingle();
    if (!membership) {
      return new Response(JSON.stringify({ error: 'Sem acesso a este notebook' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const workspaceId = membership.workspace_id as string;

    // Coleta conteúdo
    let corpus: string;
    try {
      corpus = await coletarCorpus(admin as unknown as LeitorCorpus, notebook_id);
    } catch (err) {
      console.error('notebook-podcast-generate corpus error:', err);
      return new Response(JSON.stringify({ error: 'Falha ao ler o conteúdo do notebook' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!corpus.trim()) {
      return new Response(
        JSON.stringify({ error: 'Notebook vazio — adicione notas ou documentos' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      );
    }

    const contentHash = await sha256(`${corpus}::${voice}`);

    // Cache hit
    if (!force) {
      const { data: existing } = await admin
        .from('notebook_podcasts')
        .select('*')
        .eq('notebook_id', notebook_id)
        .eq('content_hash', contentHash)
        .eq('status', 'ready')
        .maybeSingle();
      if (existing) {
        return new Response(JSON.stringify({ podcast: existing, cached: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    const { data: emAndamento, error: andamentoErr } = await admin
      .from('notebook_podcasts')
      .select('id')
      .eq('notebook_id', notebook_id)
      .eq('user_id', user.id)
      .in('status', ['queued', 'generating'])
      .gt('created_at', new Date(Date.now() - GERACAO_ABANDONADA_MS).toISOString())
      .limit(1);
    if (andamentoErr) console.error('notebook-podcast-generate andamento:', andamentoErr.message);
    if (emAndamento?.length) {
      return new Response(
        JSON.stringify({ error: 'Já existe um podcast deste notebook sendo gerado' }),
        { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // Roteiro e voz não passam pelo llm-gateway, que é quem confere o orçamento nas outras chamadas.
    const { data: budget } = await admin.rpc('check_budget', { p_workspace_id: workspaceId });
    if (budget?.configured && !budget.allowed) {
      return new Response(
        JSON.stringify({ error: 'Orçamento do workspace esgotado', reason: budget.reason }),
        { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // Cria row queued → generating (usa RLS via userClient para respeitar policies)
    const { data: row, error: insertErr } = await userClient
      .from('notebook_podcasts')
      .insert({
        notebook_id,
        workspace_id: workspaceId,
        // A policy só deixa o dono da linha criar e, depois, pedir o cancelamento.
        user_id: user.id,
        title: `Podcast — ${notebook.name}`,
        voice,
        content_hash: contentHash,
        status: 'generating',
        created_by: user.id,
      })
      .select()
      .single();

    if (insertErr || !row) {
      console.error('notebook-podcast-generate insert error:', insertErr);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 1. Gera roteiro
    try {
      const scriptRes = await fetchWithTimeout(AI_CHAT_COMPLETIONS_URL, {
        timeoutMs: SCRIPT_TIMEOUT_MS,
        method: 'POST',
        headers: {
          Authorization: `Bearer ${AI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...AI_CHAT_DEFAULTS,
          messages: [
            {
              role: 'system',
              content:
                'Você é um roteirista de podcast em PT-BR. Transforme o conteúdo do notebook em um roteiro conversacional (5-8 minutos de leitura), com introdução envolvente, 3-5 tópicos principais e encerramento. Use linguagem clara, evite jargão, e formate em parágrafos curtos.',
            },
            { role: 'user', content: `Notebook: ${notebook.name}\n\n${corpus}` },
          ],
        }),
      });
      if (!scriptRes.ok) {
        const err = await scriptRes.text();
        throw new Error(`LLM falhou [${scriptRes.status}]: ${err.slice(0, 300)}`);
      }
      const scriptJson = await scriptRes.json();
      await registrarConsumoLlm(
        admin,
        { caller: 'notebook-podcast-generate', workspaceId, userId: user.id },
        AI_CHAT_MODEL,
        scriptJson.usage,
      );
      const scriptMd: string = scriptJson.choices?.[0]?.message?.content ?? '';
      if (!scriptMd.trim()) throw new Error('Roteiro vazio retornado pelo LLM');

      await admin.from('notebook_podcasts').update({ script_md: scriptMd }).eq('id', row.id);

      // 2. Checa cancelamento antes do TTS (mais caro), entre os grupos de blocos e antes de publicar
      const cancelado = async (): Promise<Response | null> => {
        const { data: check } = await admin
          .from('notebook_podcasts')
          .select('cancel_requested')
          .eq('id', row.id)
          .maybeSingle();
        if (!check?.cancel_requested) return null;
        await admin.from('notebook_podcasts').update({ status: 'canceled' }).eq('id', row.id);
        return new Response(JSON.stringify({ podcast: { ...row, status: 'canceled' } }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      };
      const parou = await cancelado();
      if (parou) return parou;

      // 3. TTS via OpenRouter (OpenAI-compatible /audio/speech) com retry+backoff
      const deadline = Date.now() + TTS_TIMEOUT_MS;
      async function callTts(texto: string): Promise<Response> {
        const backoffs = [0, 800, 2000, 4500]; // ms
        let lastErr = '';
        for (let attempt = 0; attempt < backoffs.length; attempt++) {
          if (backoffs[attempt] > 0) {
            // Metade fixa, metade sorteada: blocos que falharam juntos não voltam todos no mesmo instante.
            const espera = backoffs[attempt] * (0.5 + Math.random() * 0.5);
            await new Promise((r) => setTimeout(r, espera));
          }
          const res = await fetchWithTimeout(`${OPENROUTER_BASE_URL}/audio/speech`, {
            timeoutMs: Math.max(1_000, deadline - Date.now()),
            method: 'POST',
            headers: {
              Authorization: `Bearer ${OPENROUTER_API_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model: 'openai/tts-1',
              voice,
              input: texto,
              response_format: 'mp3', // é este o nome do parâmetro na API
            }),
          });
          if (res.ok) return res;
          // Retry apenas em 429/5xx; erros 4xx são definitivos.
          if (res.status !== 429 && res.status < 500) {
            const err = await res.text();
            throw new Error(`TTS falhou [${res.status}]: ${err.slice(0, 300)}`);
          }
          lastErr = `${res.status} ${await res
            .text()
            .then((t) => t.slice(0, 200))
            .catch(() => '')}`;
        }
        throw new Error(`TTS falhou após retries: ${lastErr}`);
      }
      // Um bloco por chamada (o TTS tem teto de caracteres), em paralelo para caber no tempo-limite.
      // Se um falhar, o podcast inteiro falha: áudio pela metade não pode ser publicado como pronto.
      const blocos = dividirRoteiro(scriptMd);
      const partes: Uint8Array[] = [];
      let narrados = 0;
      try {
        for (let i = 0; i < blocos.length; i += VOZES_EM_PARALELO) {
          const grupo = await Promise.all(
            blocos.slice(i, i + VOZES_EM_PARALELO).map(async (bloco) => {
              const audio = new Uint8Array(await (await callTts(bloco)).arrayBuffer());
              narrados += bloco.length;
              return audio;
            }),
          );
          partes.push(...grupo);
          const parouNaVoz = await cancelado();
          if (parouNaVoz) return parouNaVoz;
        }
      } finally {
        // O que já foi narrado foi pago, mesmo cancelado ou com falha adiante. A voz é cobrada por
        // caractere e o provedor não devolve o preço: o custo vai 0 e marcado como desconhecido.
        if (narrados > 0) {
          const { error: usageError } = await admin.from('usage_records').insert({
            workspace_id: workspaceId,
            user_id: user.id,
            record_type: 'llm_call',
            tokens: null,
            cost_usd: 0,
            metadata: {
              model: 'openai/tts-1',
              provider: 'openrouter',
              caller: 'notebook-podcast-generate',
              input_chars: narrados,
              cost_unknown: true,
            },
          });
          if (usageError) console.error('notebook-podcast-generate consumo:', usageError.message);
        }
      }
      // MP3 é uma sequência de quadros independentes: juntar os bytes em ordem é um MP3 válido.
      const audioBuf = new Uint8Array(partes.reduce((total, p) => total + p.byteLength, 0));
      let posicao = 0;
      for (const parte of partes) {
        audioBuf.set(parte, posicao);
        posicao += parte.byteLength;
      }

      // 4. Upload em Storage
      const path = `podcasts/${workspaceId}/${row.id}.mp3`;
      const { error: upErr } = await admin.storage
        .from('knowledge-uploads')
        .upload(path, audioBuf, { contentType: 'audio/mpeg', upsert: true });
      if (upErr) throw upErr;

      const { data: updated, error: updateErr } = await admin
        .from('notebook_podcasts')
        .update({
          audio_url: path,
          audio_path: path,
          duration_seconds: duracaoDoMp3(audioBuf),
          status: 'ready',
        })
        .eq('id', row.id)
        .select()
        .single();
      if (updateErr) throw updateErr;

      return new Response(JSON.stringify({ podcast: updated, cached: false }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } catch (err) {
      const isTimeout = err instanceof DOMException && err.name === 'TimeoutError';
      const message = isTimeout
        ? 'A IA demorou demais para gerar o podcast (tempo-limite). Tente novamente.'
        : err instanceof Error
          ? err.message
          : String(err);
      if (isTimeout) console.error(`notebook-podcast-generate: tempo-limite no podcast ${row.id}`);
      await admin
        .from('notebook_podcasts')
        .update({ status: 'failed', error: message })
        .eq('id', row.id);
      return new Response(JSON.stringify({ error: message }), {
        status: isTimeout ? 504 : 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }),
);
