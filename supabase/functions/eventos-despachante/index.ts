// Edge `eventos-despachante`: metade de SAIDA da malha de eventos do kit
// (Promo_Tarefas_Integra-o_Sistemas 0.19.1 — `sql/promo_eventos_modelo.sql` §2).
//
// Por que existe: a metade de entrada (`eventos-inbox`) entrou sozinha e o
// comentario da migration dela diz "o Fator X consome evento nesta etapa, nao
// emite". Mas `_shared/promo-tarefas/eventos.ts` ja tinha o despachante inteiro
// e ninguem chamava: `despacharLote`, `criarHandlerDespachante` e
// `criarFilaSupabase` estavam sem uso no repo, e as RPCs que eles chamam
// (`eventos_reservar_lote`, `eventos_finalizar`) nao existiam. Resultado: mao
// unica — o ecossistema entregava aqui e nao recebia nada em troca.
//
// O que este arquivo NAO faz: nenhuma regra de negocio. Ele pega o lote pronto
// (`eventos_reservar_lote`, que ja aplica SKIP LOCKED, backoff e teto de
// tentativas no banco), monta a assinatura HMAC e faz o POST. Quem decide o que
// e evento e `eventos_publicar`; quem decide quando desistir e `eventos_finalizar`.
//
// Autenticacao: `x-cron-secret` (mesmo desenho do `cron-executor`), porque quem
// chama e `pg_cron`, nao um usuario. `verify_jwt = false` no config.toml; o
// portao do handler e o segredo. Sem segredo a funcao e fail-closed (500).
// Segredo por destino: o nome da env vem de `evento_destino.segredo_env`, entao
// rotacionar um destino nao derruba os outros.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import {
  criarFilaSupabase,
  criarHandlerDespachante,
} from '../_shared/promo-tarefas/eventos.ts';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } },
);

const despachante = criarHandlerDespachante({
  segredoCron: Deno.env.get('CRON_SECRET'),
  fila: criarFilaSupabase(supabase),
  segredoDe: (nomeEnv) => Deno.env.get(nomeEnv),
});

serve(handlerComTelemetria('eventos-despachante', (req) => despachante(req)));