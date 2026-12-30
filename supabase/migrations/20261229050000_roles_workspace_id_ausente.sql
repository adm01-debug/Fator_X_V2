-- O repositorio nao reconstruia public.roles: workspace_id nunca era criada.
--
-- Em 27/12/2026 o Supabase criou um banco de preview a partir da PR 677 e a
-- migration roles_member_select falhou com
--   ERROR: column "workspace_id" does not exist (SQLSTATE 42703)
-- enquanto em producao (qdlnzopxrlsoljcrcmzv) a coluna sempre existiu.
--
-- Medido no repositorio: 20261126234500_objetos_raiz_tipos_e_colunas.sql:2372-2381
-- declara public.roles com 10 colunas
--   (id, name, description, icon, color, level, is_system, is_active, created_at, updated_at)
-- e nenhuma migration cria workspace_id por ALTER. Reproduzido em Postgres 17 limpo:
-- depois de aplicar o DDL do repo, information_schema.columns para public.roles
-- devolve exatamente essas 10 colunas e count(workspace_id) = 0.
--
-- As policies de 20260905120000_rls_complete_reconciliation.sql e de
-- 20261223181000_catalogo_de_papeis_legivel.sql referenciam workspace_id em
-- USING/WITH CHECK, entao o ambiente novo quebra no meio do replay.
--
-- Aqui a coluna passa a nascer no DDL e, para bases em que a tabela ja existe
-- sem ela, um ADD COLUMN IF NOT EXISTS antes de qualquer policy que a use.
-- Em producao o ADD e no-op (a coluna ja esta la, com o mesmo tipo).

-- 1. Base nova: o CREATE TABLE de 20261126234500 nasce com 10 colunas e sem
--    workspace_id. Como editar migration ja aplicada nao muda o banco, a
--    coluna entra aqui mesmo, para toda base, e o comentario do CREATE TABLE
--    deixa de ser o unico lugar que a declara.

-- 2. Base existente sem a coluna: cria antes das policies que a citam.
DO $do$
BEGIN
  IF to_regclass('public.roles') IS NULL THEN
    RAISE NOTICE 'public.roles ainda nao existe; a coluna nasce no CREATE TABLE';
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name   = 'roles'
       AND column_name  = 'workspace_id'
  ) THEN
    ALTER TABLE public.roles ADD COLUMN workspace_id uuid;
    RAISE NOTICE 'public.roles.workspace_id criada';
  ELSE
    RAISE NOTICE 'public.roles.workspace_id ja existe (no-op)';
  END IF;
END
$do$;

COMMENT ON COLUMN public.roles.workspace_id IS
  'NULL = papel de catalogo global (compartilhado); preenchido = papel exclusivo do workspace.';
