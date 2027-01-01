-- VOLTA de 20261228200200_escrita_de_permissoes_so_admin.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- policy "permissions_member_insert" ON public.permissions: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "permissions_member_insert" ON public.permissions;
-- policy "permissions_member_update" ON public.permissions: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "permissions_member_update" ON public.permissions;
-- policy "permissions_member_delete" ON public.permissions: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "permissions_member_delete" ON public.permissions;

