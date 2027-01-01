-- L07-086: os smokes de WAL e de conexoes falhavam a cada 6h. O defeito do
-- detector (registro composto em IS NOT NULL) e corrigido em 20261228100800;
-- aqui ficam os dois smokes:
--   * conexoes: as amostras ficavam 5 e 10 min atras e uma amostra real caia
--     entre elas, quebrando as "3 seguidas";
--   * WAL: a amostra anterior ficava a 62 min e perdia para uma real mais nova.
-- Troca so os trechos, preservando o resto das funcoes em vigor.

-- Volta: docs/db/voltas/20261228300800_smokes_de_saude_estaveis.sql
DO $$
DECLARE
  r record;
  alvo regprocedure;
  def text;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('internal.smoke_test_wal_growth()',
       'v_now - interval ''62 minutes''', 'v_now - interval ''55 minutes'''),
      ('internal.smoke_test_connections_saturation()',
       'v_now - interval ''10 minutes'', 50', 'v_now - interval ''2 seconds'', 50'),
      ('internal.smoke_test_connections_saturation()',
       'v_now - interval ''5 minutes'', 50', 'v_now - interval ''1 second'', 50')
    ) AS t(assinatura, antigo, novo)
  LOOP
    alvo := to_regprocedure(r.assinatura);
    CONTINUE WHEN alvo IS NULL;
    def := pg_get_functiondef(alvo);
    IF position(r.antigo IN def) > 0 THEN
      EXECUTE replace(def, r.antigo, r.novo);
    END IF;
    IF position(r.novo IN pg_get_functiondef(alvo)) = 0 THEN
      RAISE EXCEPTION 'correcao nao aplicada em %', r.assinatura;
    END IF;
  END LOOP;
END $$;
