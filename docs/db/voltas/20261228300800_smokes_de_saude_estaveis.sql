-- VOLTA de 20261228300800_smokes_de_saude_estaveis.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- O que NAO se desfaz: nada. Devolve os trechos trocados por esta migration.
BEGIN;
DO $$
DECLARE
  r record;
  alvo regprocedure;
  def text;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('internal.smoke_test_wal_growth()',
       'v_now - interval ''55 minutes''', 'v_now - interval ''62 minutes'''),
      ('internal.smoke_test_connections_saturation()',
       'v_now - interval ''2 seconds'', 50', 'v_now - interval ''10 minutes'', 50'),
      ('internal.smoke_test_connections_saturation()',
       'v_now - interval ''1 second'', 50', 'v_now - interval ''5 minutes'', 50')
    ) AS t(assinatura, antigo, novo)
  LOOP
    alvo := to_regprocedure(r.assinatura);
    CONTINUE WHEN alvo IS NULL;
    def := pg_get_functiondef(alvo);
    IF position(r.antigo IN def) > 0 THEN
      EXECUTE replace(def, r.antigo, r.novo);
    END IF;
  END LOOP;
END $$;
COMMIT;