// Edge `eventos-inbox`: recebedor generico da malha de eventos do kit
// (Promo_Tarefas_Integra-o_Sistemas 0.19.1 — `sql/promo_eventos_modelo.sql` secao 3).
//
// Por que existe: o DP V3 ja publica colaborador.criado/atualizado/desligado e o
// Finance publica pedido.*, mas o Fator X nao tinha porta de entrada — o
// pedido do coordenador (mural 14/12 22:03) ficou sem resposta porque nenhuma
// edge daqui expunha `eventos_receber`. A cota de IA por colaborador depende de
// receber esses eventos para abrir, ajustar e encerrar a cota.
//
// O que este arquivo NAO faz: nenhuma regra de negocio. Ele confere a assinatura
// HMAC e grava o envelope em `evento_inbox` (dedup pelo `evento_id` unico).
// As acoes por tipo entram na migration seguinte, quando o dono liberar o
// desenho da carteira de creditos (ESPEC-CREDITOS-E-AGENTES-POR-CARGO §3.4).
//
// Deploy com verify_jwt = false: a autenticacao e a assinatura HMAC, nao JWT
// (declarado em supabase/config.toml junto com o motivo).
// Segredo: PROMO_EVENTOS_WEBHOOK_SECRETS — varios separados por virgula =
// rotacao sem parada. Sem segredo a funcao e fail-closed (500 `sem_segredo`,
// nada e gravado), o que e o comportamento do kit.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
} from '../_shared/mod.ts';
import { lerSegredos } from '../_shared/promo-tarefas/assinatura.ts';
import { criarCaixaSupabase, criarHandlerRecebedor } from '../_shared/promo-tarefas/eventos.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

const recebedor = criarHandlerRecebedor({
  segredos: lerSegredos(Deno.env.get('PROMO_EVENTOS_WEBHOOK_SECRETS')),
  caixa: criarCaixaSupabase(
    createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false },
    }),
  ),
});

// Freio antes da assinatura: HMAC invalido nao pode virar custo de CPU livre.
serve(
  handlerComTelemetria('eventos-inbox', async (req) => {
    const rate = await checkRateLimit(getRateLimitIdentifier(req), RATE_LIMITS.webhook);
    if (!rate.allowed) return createRateLimitResponse(rate);
    return recebedor(req);
  }),
);
