/**
 * Etapa 447 do plano de IA: teste diário das chaves de provedor.
 *
 * Cada chave é testada com a rota mais barata que o próprio provedor oferece para dizer
 * "a sua chave vale" — listar modelos, na maioria. Recusa, falta de crédito, chave ausente
 * ou modelo retirado abrem o aviso do gestor de TI no mesmo dia (`_shared/avisoDeProvedor.ts`),
 * uma vez por dia e por provedor.
 *
 * Por que existe: no Gifts uma chave inválida parou 13 funções por cinco meses sem aviso
 * (D236); no Singu o modelo configurado foi retirado e ninguém soube por 14 dias (D240).
 *
 * Chamada pelo pg_cron uma vez por dia (migration 20261230070000), com `x-cron-secret`.
 * Devolve o resultado de cada provedor; nunca lança por causa de um provedor fora.
 *
 * A chave nunca aparece na resposta, no log nem no aviso: o texto é código + nome do provedor.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { getCorsHeaders, jsonResponse, errorResponse } from '../_shared/cors.ts';
import { identifyCaller } from '../_shared/callerIdentity.ts';
import {
  testarChavesDosProvedores,
  type ChaveDeProvedor,
} from '../_shared/avisoDeProvedor.ts';

/** Uma chamada GET barata ao provedor; devolve status e início do corpo. */
async function bater(url: string, cabecalhos: Record<string, string>): Promise<{ status: number; corpo: string }> {
  const resposta = await fetch(url, {
    method: 'GET',
    headers: cabecalhos,
    signal: AbortSignal.timeout(15_000),
  });
  const corpo = await resposta.text().catch(() => '');
  return { status: resposta.status, corpo: corpo.slice(0, 300) };
}

/** As chaves que a porta usa, na ordem em que ela as tenta. */
function chavesDaPorta(): ChaveDeProvedor[] {
  const deepseek = Deno.env.get('DEEPSEEK_API_KEY');
  const hermes = Deno.env.get('HERMES_API_KEY');
  const hf = Deno.env.get('HF_API_TOKEN');

  return [
    {
      provedor: 'deepseek',
      chave: deepseek,
      testar: (chave) =>
        bater('https://api.deepseek.com/models', { Authorization: `Bearer ${chave}` }),
    },
    {
      provedor: 'hermes',
      chave: hermes,
      testar: (chave) => {
        const base = Deno.env.get('HERMES_BASE_URL');
        const url = base ? `${base.replace(/\/+$/, '')}/models` : null;
        if (!url) return Promise.resolve({ status: 404, corpo: 'model not configured' });
        return bater(url, { Authorization: `Bearer ${chave}` });
      },
    },
    {
      provedor: 'huggingface',
      chave: hf,
      testar: (chave) => bater('https://huggingface.co/api/whoami-v2', { Authorization: `Bearer ${chave}` }),
    },
  ];
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: getCorsHeaders(req) });
  if (req.method !== 'POST' && req.method !== 'GET') {
    return jsonResponse(req, { error: 'method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!serviceKey) return jsonResponse(req, { error: 'chave de servico ausente' }, 500);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const chamador = await identifyCaller(req, admin, { jobName: 'teste-diario-das-chaves' });
  if (chamador.error) return chamador.error;
  if (chamador.kind !== 'cron') {
    // Quem está na tela não gasta chamada de provedor; o teste é da plataforma.
    return errorResponse(req, 'Somente o job diário roda o teste das chaves', 403);
  }

  const resultados = await testarChavesDosProvedores(admin, chavesDaPorta());
  const comProblema = resultados.filter((r) => r.codigo !== null);

  console.log(
    JSON.stringify({
      event: 'teste_diario_das_chaves',
      testadas: resultados.length,
      com_problema: comProblema.map((r) => ({ provedor: r.provedor, codigo: r.codigo, status: r.status })),
    }),
  );

  return jsonResponse(req, { testadas: resultados.length, resultados });
});