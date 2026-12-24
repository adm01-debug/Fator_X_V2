-- ============================================================
-- Auditoria de banco: fecha o acesso anônimo às views de auditoria
-- e expõe o mesmo conteúdo por RPC com guard de administrador.
--
-- ACHADO (medido em 17/12/2026, Postgres 16.15 descartável, não em produção):
--   `_audit_security_definer` (20260724000001) e `_audit_rls_automation`
--   (20260724000003) são criadas sem GRANT explícito. Na plataforma Supabase o
--   default privilege de `public` concede ALL (inclusive SELECT) a `anon` e
--   `authenticated` — o próprio `docs/agentes/banco.md` §"Regras de migration" item 4
--   registra esse comportamento. As duas views não têm `security_invoker`
--   (`pg_class.reloptions IS NULL`), logo executam com os privilégios do dono
--   sobre `pg_proc`/`pg_policies`.
--   Reprodução: com `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES
--   TO anon, authenticated` aplicado antes do CREATE VIEW, `SET ROLE anon;
--   SELECT count(*) FROM _audit_security_definer` devolve linhas.
--   Efeito: quem tem a anon key enumera toda função de `public` executável por
--   anon/authenticated (com o indicador de quem não fixa `search_path`) e todas as
--   políticas RLS das 15 tabelas de automação. É reconhecimento, não exploração
--   direta — mas é mapa de ataque entregue pronto.
--
-- O QUE ESTA MIGRATION FAZ
--   1. REVOKE ALL nas duas views para `anon` e `authenticated`.
--   2. Cria duas RPC SECURITY DEFINER com o mesmo guard já usado em
--      `admin_list_account_lockouts` (20261129021000): `is_workspace_admin`.
--   3. A tela "Postura do Banco" (`src/components/security/DbPosturePanel.tsx`)
--      passa a ler por essas RPC.
--
-- NÃO É DESTRUTIVA: não apaga dado nem objeto; só estreita grant e adiciona função.
-- Reversão no rodapé.
-- ============================================================

-- ─── 1. Fecha o acesso direto às views ────────────────────────
DO $$
BEGIN
  IF to_regclass('public._audit_security_definer') IS NOT NULL THEN
    REVOKE ALL ON public._audit_security_definer FROM anon, authenticated;
  END IF;
  IF to_regclass('public._audit_rls_automation') IS NOT NULL THEN
    REVOKE ALL ON public._audit_rls_automation FROM anon, authenticated;
  END IF;
END;
$$;

-- ─── 2. Exposição controlada ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_audit_security_definer(p_workspace uuid)
RETURNS TABLE (
  function_name text,
  schema text,
  has_search_path boolean,
  needs_review boolean,
  comment text
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace) THEN
    RAISE EXCEPTION 'Acesso negado: requer administrador do workspace' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT v.function_name::text,
         v.schema::text,
         v.has_search_path,
         v.needs_review,
         v.comment::text
  FROM public._audit_security_definer v
  ORDER BY v.needs_review DESC, v.function_name
  LIMIT 1000;
END;
$$;

COMMENT ON FUNCTION public.admin_audit_security_definer(uuid) IS
  'Lê _audit_security_definer com guard de administrador do workspace. A view crua não é mais legível por anon/authenticated.';

CREATE OR REPLACE FUNCTION public.admin_audit_rls_automation(p_workspace uuid)
RETURNS TABLE (
  schemaname text,
  tablename text,
  policyname text,
  cmd text
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace) THEN
    RAISE EXCEPTION 'Acesso negado: requer administrador do workspace' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT v.schemaname::text,
         v.tablename::text,
         v.policyname::text,
         v.cmd::text
  FROM public._audit_rls_automation v
  ORDER BY v.tablename, v.cmd
  LIMIT 1000;
END;
$$;

COMMENT ON FUNCTION public.admin_audit_rls_automation(uuid) IS
  'Lê _audit_rls_automation com guard de administrador do workspace. Tabela da lista ausente no retorno está sem política.';

-- ─── 3. Grants das RPC ────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION public.admin_audit_security_definer(uuid) FROM PUBLIC, anon;
<<<<<<< HEAD

REVOKE EXECUTE ON FUNCTION public.admin_audit_rls_automation(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.admin_audit_security_definer(uuid) TO authenticated;

=======
REVOKE EXECUTE ON FUNCTION public.admin_audit_rls_automation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_audit_security_definer(uuid) TO authenticated;
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
GRANT EXECUTE ON FUNCTION public.admin_audit_rls_automation(uuid) TO authenticated;

-- ============================================================
-- REVERSÃO
--   DROP FUNCTION IF EXISTS public.admin_audit_security_definer(uuid);
--   DROP FUNCTION IF EXISTS public.admin_audit_rls_automation(uuid);
--   GRANT SELECT ON public._audit_security_definer TO anon, authenticated;
--   GRANT SELECT ON public._audit_rls_automation  TO anon, authenticated;
--   (só reverta o GRANT se quiser reabrir a leitura anônima — era o estado vulnerável)
<<<<<<< HEAD
-- ============================================================;
=======
-- ============================================================
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
