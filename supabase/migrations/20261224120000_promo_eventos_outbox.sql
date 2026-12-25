-- Adocao da metade de SAIDA da malha de eventos do kit
-- (Promo_Tarefas_Integra-o_Sistemas 0.19.1, `sql/promo_eventos_modelo.sql` §2,
-- §3 e §4) — outbox, catalogo de destinos e despachante.
--
-- POR QUE. A metade de ENTRADA entrou em 20261215230000_promo_eventos_inbox.sql,
-- que registra em comentario: "o Fator X consome evento nesta etapa, nao emite".
-- Mas `_shared/promo-tarefas/eventos.ts` ja estava na main com o despachante
-- inteiro (`despacharLote`, `criarHandlerDespachante`) e `criarFilaSupabase`
-- chamando `eventos_reservar_lote` e `eventos_finalizar`. Prova de que faltava
-- peca: `git grep despacharLote` nao retornava nenhum chamador e nenhuma
-- migration criava as duas RPCs — o despachante era codigo morto, e o Fator X
-- nao tinha como publicar evento para DP V3, Finance, zapp-web nem Singu.
--
-- Sem esta migration o ecossistema e mao unica: os outros sistemas entregam no
-- `evento_inbox` daqui, mas nenhum ganha em troca. Com ela, cada fato do Fator X
-- (pedido aprovado, credito estourado, cliente criado) vira evento assinado com
-- retentativa, em vez de chamada HTTP solta que se perde quando o destino cai.
--
-- GARANTIAS.
-- 1. `evento_outbox` guarda o envelope e a lista de destinos; o mesmo evento para
--    N destinos gera N linhas de entrega (`evento_entrega`), chave unica
--    (evento_id, destino), para cada destino ter a propria tentativa e o proprio erro.
-- 2. `eventos_reservar_lote` trava as linhas com `FOR UPDATE SKIP LOCKED` e marca
--    `em_voo_ate`. Dois despachantes em paralelo nunca pegam a mesma linha, e
--    processo que morrer no meio libera a linha sozinho quando o prazo vence.
-- 3. Backoff exponencial (30s * 2^tentativas, teto 1h) e `morto` apos
--    `max_tentativas`. Destino que devolve 2xx sai de circulacao na hora.
-- 4. Destino e resolvido em `evento_destino` (nome -> url + nome da env do
--    segredo), nunca por URL vinda do chamador: isso impede SSRF via payload.
--    A URL nao e gravada aqui — vem por `eventos_registrar_destino`, feito pelo
--    dono do segredo, e `segredo_env` aponta para o env da edge despachante.
-- 5. Append-only na pratica: reenfileirar nao apaga linha, so zera o estado da
--    entrega especifica. Na duvida o evento fica, nunca some.
--
-- O QUE ESTA MIGRATION NAO FAZ: nao publica evento sozinha (nenhum gatilho aqui),
-- nao conhece URL de ninguem (`evento_destino` nasce vazia) e nao liga o cron
-- quando `pg_cron` nao existe. Nada acontece enquanto o dono nao cadastrar
-- destino — e nada quebra por isso.
--
-- Reversao: `SELECT cron.unschedule('eventos-despachante')`, depois `DROP VIEW
-- public.evento_fila_saude` e `DROP TABLE` em `evento_entrega`, `evento_outbox`,
-- `evento_destino`, na ordem inversa das dependencias.

-- 1. Catalogo de destinos (quem recebe, em que URL, com qual segredo)
CREATE TABLE IF NOT EXISTS public.evento_destino (
  destino      text PRIMARY KEY CHECK (destino ~ '^[a-z0-9][a-z0-9._-]*$'),
  url          text NOT NULL CHECK (url ~ '^https://'),
  segredo_env  text NOT NULL CHECK (segredo_env ~ '^[A-Z][A-Z0-9_]*$'),
  ativo        boolean NOT NULL DEFAULT true,
  criado_em    timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.evento_destino IS
  'Quem recebe evento do Fator X: nome -> URL https e nome da env do segredo HMAC. Vazia ate o dono cadastrar.';

-- 2. Outbox: o envelope publicado
CREATE TABLE IF NOT EXISTS public.evento_outbox (
  evento_id    uuid PRIMARY KEY,
  tipo         text NOT NULL CHECK (tipo ~ '^[a-z0-9_]+(\.[a-z0-9_]+)+$'),
  versao       int  NOT NULL DEFAULT 1 CHECK (versao > 0),
  origem       text,
  ocorrido_em  timestamptz NOT NULL DEFAULT now(),
  ids          jsonb NOT NULL DEFAULT '{}'::jsonb,
  dados        jsonb NOT NULL DEFAULT '{}'::jsonb,
  publicado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS evento_outbox_tipo_idx ON public.evento_outbox (tipo, publicado_em DESC);

COMMENT ON TABLE public.evento_outbox IS
  'Envelope publicado pelo Fator X (append-only). Uma linha por fato; as entregas ficam em evento_entrega.';

-- 3. Entrega por destino: aqui vive a tentativa, o erro e o backoff
CREATE TABLE IF NOT EXISTS public.evento_entrega (
  evento_id      uuid NOT NULL REFERENCES public.evento_outbox(evento_id) ON DELETE CASCADE,
  destino        text NOT NULL REFERENCES public.evento_destino(destino) ON DELETE CASCADE,
  status         text NOT NULL DEFAULT 'pendente'
                 CHECK (status IN ('pendente', 'entregue', 'falha', 'morto')),
  tentativas     int  NOT NULL DEFAULT 0 CHECK (tentativas >= 0),
  max_tentativas int  NOT NULL DEFAULT 8 CHECK (max_tentativas > 0),
  proxima_em     timestamptz NOT NULL DEFAULT now(),
  em_voo_ate     timestamptz,
  ultimo_erro    text,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (evento_id, destino)
);
CREATE INDEX IF NOT EXISTS evento_entrega_pronta_idx
  ON public.evento_entrega (proxima_em)
  WHERE status IN ('pendente', 'falha');

COMMENT ON TABLE public.evento_entrega IS
  'Uma linha por (evento, destino). `em_voo_ate` e o travao do despachante: venceu, volta para a fila.';

-- 4. Publicar: grava o envelope e cria uma entrega para cada destino ativo
CREATE OR REPLACE FUNCTION public.eventos_publicar(
  p_evento_id uuid,
  p_tipo text,
  p_origem text,
  p_ocorrido_em timestamptz,
  p_ids jsonb,
  p_dados jsonb,
  p_destinos text[] DEFAULT NULL
)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_novos int;
BEGIN
  -- Um evento por id: republicar o mesmo id nao duplica fato nem entrega.
  INSERT INTO public.evento_outbox (evento_id, tipo, versao, origem, ocorrido_em, ids, dados)
  VALUES (p_evento_id, p_tipo, 1, p_origem, coalesce(p_ocorrido_em, now()),
          coalesce(p_ids, '{}'::jsonb), coalesce(p_dados, '{}'::jsonb))
  ON CONFLICT (evento_id) DO NOTHING;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- p_destinos NULL = todos os destinos ativos; lista = so os pedidos e ativos.
  INSERT INTO public.evento_entrega (evento_id, destino)
  SELECT p_evento_id, d.destino
    FROM public.evento_destino d
   WHERE d.ativo
     AND (p_destinos IS NULL OR d.destino = ANY (p_destinos))
  ON CONFLICT (evento_id, destino) DO NOTHING;

  GET DIAGNOSTICS v_novos = ROW_COUNT;
  RETURN v_novos;
END;
$$;

COMMENT ON FUNCTION public.eventos_publicar(uuid,text,text,timestamptz,jsonb,jsonb,text[]) IS
  'Publica um evento e enfileira a entrega em cada destino. Devolve quantas entregas criou (0 = evento repetido).';

-- 5. Reservar lote para o despachante (SKIP LOCKED: dois despachantes nao se atropelam)
CREATE OR REPLACE FUNCTION public.eventos_reservar_lote(p_limite int DEFAULT 25)
RETURNS TABLE (
  evento_id uuid,
  destino text,
  tentativas int,
  url text,
  segredo_env text,
  envelope jsonb
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH prontas AS (
    SELECT e.evento_id, e.destino
      FROM public.evento_entrega e
     WHERE e.status IN ('pendente', 'falha')
       AND e.proxima_em <= now()
       AND (e.em_voo_ate IS NULL OR e.em_voo_ate <= now())
     ORDER BY e.proxima_em
     LIMIT greatest(coalesce(p_limite, 25), 1)
     FOR UPDATE SKIP LOCKED
  ), presas AS (
    UPDATE public.evento_entrega e
       SET em_voo_ate = now() + interval '2 minutes',
           tentativas = e.tentativas + 1,
           atualizado_em = now()
      FROM prontas p
     WHERE e.evento_id = p.evento_id AND e.destino = p.destino
   RETURNING e.evento_id, e.destino, e.tentativas
  )
  SELECT pr.evento_id, pr.destino, pr.tentativas, d.url, d.segredo_env,
         jsonb_build_object(
           'evento_id', o.evento_id,
           'tipo', o.tipo,
           'versao', o.versao,
           'origem', o.origem,
           'ocorrido_em', o.ocorrido_em,
           'ids', o.ids,
           'dados', o.dados
         )
    FROM presas pr
    JOIN public.evento_outbox o ON o.evento_id = pr.evento_id
    JOIN public.evento_destino d ON d.destino = pr.destino
   WHERE d.ativo;
$$;

COMMENT ON FUNCTION public.eventos_reservar_lote(int) IS
  'Reserva entregas prontas para o despachante. Incrementa tentativas e segura a linha por 2 min (em_voo_ate).';

-- 6. Finalizar: 2xx = entregue; resto = volta com backoff; estourou = morto
CREATE OR REPLACE FUNCTION public.eventos_finalizar(
  p_evento_id uuid,
  p_destino text,
  p_ok boolean,
  p_erro text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tent int;
  v_max  int;
  v_status text;
BEGIN
  UPDATE public.evento_entrega e
     SET em_voo_ate = NULL,
         ultimo_erro = CASE WHEN p_ok THEN NULL ELSE left(coalesce(p_erro, 'falha_sem_detalhe'), 500) END,
         status = CASE
                    WHEN p_ok THEN 'entregue'
                    WHEN e.tentativas >= e.max_tentativas THEN 'morto'
                    ELSE 'falha'
                  END,
         -- 30s * 2^tentativas, teto de 1h: falha passageira resolve, queda longa nao martela
         proxima_em = CASE
                        WHEN p_ok THEN e.proxima_em
                        ELSE now() + least(
                          make_interval(secs => 30 * power(2, least(e.tentativas, 11))::int),
                          interval '1 hour')
                      END,
         atualizado_em = now()
   WHERE e.evento_id = p_evento_id AND e.destino = p_destino
  RETURNING e.status, e.tentativas, e.max_tentativas INTO v_status, v_tent, v_max;

  RETURN v_status;
END;
$$;

COMMENT ON FUNCTION public.eventos_finalizar(uuid,text,boolean,text) IS
  'Fecha uma entrega: ok vira entregue; falha volta com backoff; no limite vira morto. Devolve o status final.';

-- 7. Reenfileirar: destrava manualmente um `morto` sem perder a linha
CREATE OR REPLACE FUNCTION public.eventos_reenfileirar(p_evento_id uuid, p_destino text DEFAULT NULL)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_n int;
BEGIN
  UPDATE public.evento_entrega e
     SET status = 'pendente',
         tentativas = 0,
         proxima_em = now(),
         em_voo_ate = NULL,
         ultimo_erro = NULL,
         atualizado_em = now()
   WHERE e.evento_id = p_evento_id
     AND (p_destino IS NULL OR e.destino = p_destino)
     AND e.status <> 'entregue';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

COMMENT ON FUNCTION public.eventos_reenfileirar(uuid,text) IS
  'Devolve entrega morta/falha para a fila zerando as tentativas. Nunca apaga linha.';

-- 8. Saude da fila (o que a tela de monitor e o Slack leem)
CREATE OR REPLACE VIEW public.evento_fila_saude AS
SELECT
  destino,
  count(*) FILTER (WHERE status = 'pendente')            AS pendentes,
  count(*) FILTER (WHERE status = 'falha')               AS com_falha,
  count(*) FILTER (WHERE status = 'entregue')            AS entregues,
  count(*) FILTER (WHERE status = 'morto')               AS mortos,
  min(proxima_em) FILTER (WHERE status IN ('pendente', 'falha')) AS proxima_tentativa,
  max(ultimo_erro) FILTER (WHERE status <> 'entregue')   AS ultimo_erro
FROM public.evento_entrega
GROUP BY destino;

COMMENT ON VIEW public.evento_fila_saude IS
  'Um resumo por destino: quantos pendentes, falhas, entregues e mortos. Alerta quando `mortos` cresce.';

-- 9. Permissoes: service_role escreve pelas RPCs; o app so le a saude
REVOKE ALL ON FUNCTION public.eventos_publicar(uuid,text,text,timestamptz,jsonb,jsonb,text[]) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.eventos_reservar_lote(int) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.eventos_finalizar(uuid,text,boolean,text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.eventos_reenfileirar(uuid,text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.eventos_publicar(uuid,text,text,timestamptz,jsonb,jsonb,text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.eventos_reservar_lote(int) TO service_role;
GRANT EXECUTE ON FUNCTION public.eventos_finalizar(uuid,text,boolean,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.eventos_reenfileirar(uuid,text) TO service_role;

ALTER TABLE public.evento_destino ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evento_outbox  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evento_entrega ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.evento_destino, public.evento_outbox, public.evento_entrega FROM anon, authenticated;
GRANT ALL ON public.evento_destino, public.evento_outbox, public.evento_entrega TO service_role;
GRANT SELECT ON public.evento_fila_saude TO authenticated, service_role;

-- 10. Cron do despachante. A cada minuto porque o backoff e medido em segundos;
-- lote curto (25) para nao segurar a transacao.
--
-- Mesmo desenho do `notify_slack_on_agent_run`: a URL vem de
-- `app.settings.supabase_url` e o segredo de `app.settings.eventos_cron_secret`
-- — best-effort, sem configurar nao acontece nada e nada quebra. O segredo que
-- vai como `x-cron-secret` e o MESMO `CRON_SECRET` que a edge le.
CREATE OR REPLACE FUNCTION public.eventos_despachar_cron()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_base   text := NULLIF(current_setting('app.settings.supabase_url', true), '');
  v_secret text := NULLIF(current_setting('app.settings.eventos_cron_secret', true), '');
BEGIN
  IF v_base IS NULL OR v_secret IS NULL THEN
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := rtrim(v_base, '/') || '/functions/v1/eventos-despachante',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
EXCEPTION WHEN OTHERS THEN
  -- Best-effort: o proximo minuto tenta de novo, e a entrega ficou reservada no banco.
  RAISE WARNING 'eventos_despachar_cron falhou (best-effort): %', SQLERRM;
END;
$fn$;

COMMENT ON FUNCTION public.eventos_despachar_cron() IS
  'Dispara eventos-despachante via pg_net a cada minuto. Sem app.settings.supabase_url/eventos_cron_secret nao faz nada.';

REVOKE ALL ON FUNCTION public.eventos_despachar_cron() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      PERFORM cron.unschedule('eventos-despachante');
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    PERFORM cron.schedule('eventos-despachante', '* * * * *',
      $cron$SELECT public.eventos_despachar_cron()$cron$);
  END IF;
END;
$$;