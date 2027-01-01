-- VOLTA de 20261228500400_security_alerts_admin_plataforma.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- policy "security_alerts_platform_admin_select" ON public.security_alerts: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "security_alerts_platform_admin_select" ON public.security_alerts;
-- policy "security_alerts_platform_admin_update" ON public.security_alerts: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "security_alerts_platform_admin_update" ON public.security_alerts;

