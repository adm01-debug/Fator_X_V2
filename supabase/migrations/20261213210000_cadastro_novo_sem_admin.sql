-- R6 do anexo GESTAO-DE-ACESSOS (inventário E008/ACE-14): cadastro novo deixa de virar admin.
--
-- Medido em produção (qdlnzopxrlsoljcrcmzv, somente leitura, 13/12/2026):
--  - public.handle_new_user (gatilho on_auth_user_created em auth.users) criava um workspace com
--    owner_id = usuário novo e o inseria em workspace_members com role 'admin'.
--  - Isso dava admin por 3 caminhos de uma vez:
--      1. is_workspace_admin(uuid, uuid): ramo "workspaces.owner_id = usuário";
--      2. is_workspace_admin(uuid, uuid): ramo "workspace_members.role IN ('owner','admin')";
--      3. trg_auto_assign_admin (AFTER INSERT em workspace_members): dono sem workspace_admin no
--         workspace recebe user_roles.role_key = 'workspace_admin' — e useRBAC.ts libera tudo a ele.
--  - Trocar só 'admin' por 'viewer' não resolveria: o dono continua admin pelos caminhos 1 e 3.
--  - A policy workspaces_all (ALL, owner_id = auth.uid()) também deixava qualquer usuário logado criar
--    um workspace pela API e virar admin dele pelos mesmos caminhos 1 e 3. Nenhuma tela cria workspace
--    (grep `from('workspaces')` em src/ e supabase/functions/: só leitura).
--
-- O que muda:
--  - handle_new_user não cria mais workspace nem vínculo: a pessoa nasce sem papel em workspace nenhum
--    (o mínimo). Acesso só por concessão de um admin do workspace: convite (invite_workspace_member,
--    que exige conta existente e papel padrão 'viewer') e, se for o caso, troca de papel na tela de
--    Time (setMemberRole).
--  - Policy RESTRICTIVE nega INSERT em public.workspaces a authenticated/anon. service_role (plataforma)
--    continua criando workspace. SELECT/UPDATE/DELETE do dono não mudam.
--
-- Quem perde acesso: ninguém. Os 11 usuários e 12 workspaces existentes não são tocados.
--
-- Rollback (lógico): recriar handle_new_user com o corpo anterior (supabase/migrations/
-- 20260331110311_*.sql:25-41) e `DROP POLICY IF EXISTS workspaces_insert_so_plataforma ON public.workspaces;`.
--
-- Idempotente: CREATE OR REPLACE + DROP POLICY IF EXISTS antes do CREATE POLICY.

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Cadastro novo não ganha workspace nem papel (R6). Acesso só por convite de admin do workspace.
  RETURN NEW;
END;
$function$;

DROP POLICY IF EXISTS workspaces_insert_so_plataforma ON public.workspaces;
CREATE POLICY workspaces_insert_so_plataforma
  ON public.workspaces
  AS RESTRICTIVE
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (false);
