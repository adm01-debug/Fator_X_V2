-- VOLTA de 20261228301200_valida_status_de_avaliacao.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- O que NAO se desfaz: VALIDATE de constraint e irreversivel; nada foi trocado.
-- Nao ha DDL a executar. (Numa restauracao, a constraint volta NOT VALID pela
-- definicao de 20261229500100; conferir antes com pg_constraint.convalidated.)
SELECT 1;