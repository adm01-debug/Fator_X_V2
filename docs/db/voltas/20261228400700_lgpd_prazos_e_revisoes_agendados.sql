-- VOLTA de 20261228400700_lgpd_prazos_e_revisoes_agendados.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- public.lgpd_check_sar_deadlines: devolver a definicao de 20261129009000_rotinas_sistema_service_role.sql (cole a saida de pg_get_functiondef de antes).
-- public.lgpd_send_review_reminders: devolver a definicao de 20261129009000_rotinas_sistema_service_role.sql (cole a saida de pg_get_functiondef de antes).
SELECT cron.unschedule('lgpd-check-sar-deadlines') FROM cron.job WHERE jobname = 'lgpd-check-sar-deadlines';
SELECT cron.unschedule('lgpd-send-review-reminders') FROM cron.job WHERE jobname = 'lgpd-send-review-reminders';

