-- Etapa 116 (RATE-01): rate limit compartilhado entre isolates para os endpoints
-- que gastam dinheiro.
--
-- O limitador de _shared/rate-limiter.ts guarda as marcas em um Map na memoria do
-- isolate. O limite efetivo e maxRequests x numero de isolates ativos, e e
-- justamente sob carga que o numero de isolates cresce -- ou seja, o teto de
-- custo afrouxa quando deveria apertar. Nao e bug do helper: e um limite local
-- usado onde se precisava de limite global.
--
-- Escopo deliberado: NAO sao as 83 functions. Sao as tres que usam
-- RATE_LIMITS.oracle (3 por minuto), que sao as caras por chamada:
-- oracle-research e cerebro-query. As demais seguem no limitador em memoria, que
-- continua servindo como defesa contra abuso acidental.
--
-- A contagem e o registro acontecem na MESMA instrucao (CTE com INSERT ...
-- RETURNING alimentando o COUNT). Uma implementacao com SELECT count(*) seguido
-- de INSERT, do lado do Deno, teria corrida entre os dois passos.
--
-- LIMITE CONHECIDO, declarado em vez de escondido: sem lock explicito, dois
-- pedidos exatamente simultaneos podem ambos ver a mesma contagem e ambos serem
-- aceitos -- estouro de no maximo (concorrencia - 1) por janela. Aceitavel para
-- teto de custo com folga de 3/min; se um dia precisar ser exato, trocar por
-- advisory lock por (identifier, bucket).

CREATE TABLE IF NOT EXISTS public.rate_limit_hits (
  id BIGSERIAL PRIMARY KEY,
  identifier TEXT NOT NULL,
  bucket TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_hits_lookup
  ON public.rate_limit_hits (identifier, bucket, created_at DESC);

ALTER TABLE public.rate_limit_hits ENABLE ROW LEVEL SECURITY;

-- Sem policies: a tabela nao e lida nem escrita por cliente. O acesso e so pela
-- RPC SECURITY DEFINER abaixo. Nenhum GRANT para anon/authenticated.

-- A tabela cresce com o trafego; a limpeza roda dentro da propria RPC, com
-- probabilidade de 1/50 por chamada, para nao cobrar DELETE em todo pedido.
CREATE OR REPLACE FUNCTION public.check_rate_limit_shared(
  p_identifier TEXT,
  p_bucket TEXT,
  p_window_ms INTEGER,
  p_max INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_count INTEGER;
BEGIN
  IF (random() * 50) < 1 THEN
    DELETE FROM public.rate_limit_hits
     WHERE created_at < now() - interval '10 minutes';
  END IF;

  WITH inserted AS (
    INSERT INTO public.rate_limit_hits (identifier, bucket)
    SELECT p_identifier, p_bucket
    WHERE (
      SELECT count(*) FROM public.rate_limit_hits
       WHERE identifier = p_identifier
         AND bucket = p_bucket
         AND created_at > now() - make_interval(secs => p_window_ms / 1000.0)
    ) < p_max
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM inserted;

  RETURN jsonb_build_object('allowed', v_count = 1);
END $function$;

REVOKE ALL ON FUNCTION public.check_rate_limit_shared(TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_rate_limit_shared(TEXT, TEXT, INTEGER, INTEGER) TO authenticated;
