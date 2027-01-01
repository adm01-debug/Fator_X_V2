-- VOLTA de 20261228200400_regras_de_alerta_aceitam_p99_e_rate.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- constraint alert_rules_aggregation_check: devolver a definicao de 20261129012000_alert_rules_banco.sql.
ALTER TABLE public.alert_rules DROP CONSTRAINT IF EXISTS alert_rules_aggregation_check;
ALTER TABLE public.alert_rules ADD CONSTRAINT alert_rules_aggregation_check
  CHECK (aggregation = ANY (ARRAY['avg','sum','max','min','p95','count']));
