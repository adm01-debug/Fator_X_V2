-- E099, lote 2 de 3 (auditoria e papeis): o administrador do espaco passa a ver o
-- segundo fator de cada pessoa e a poder apagar a inscricao quando o aparelho se
-- perde. Sem isso o unico caminho de recuperacao e o dono da conta pedir socorro,
-- porque `user_2fa` so aceita leitura e escrita do proprio `user_id`.
--
-- Regras medidas no repositorio antes de escrever isto:
--   * `user_2fa` (20260416180824): `user_id` unico, `secret`, `enabled`,
--     `backup_codes`, `last_verified_at`. RLS ligada com uma unica policy
--     "Users manage own 2FA" (auth.uid() = user_id).
--   * `is_workspace_admin(uuid, uuid)` vigente (20261202210000): `SECURITY DEFINER`,
--     `search_path = public`, confere `auth.uid()` e responde `true` por posse do
--     workspace ou por `workspace_members.role in ('owner','admin')`. E a mesma
--     autoridade que a RLS das tabelas de SSO e de residencia usa.
--   * `user_roles` tem `user_id` e `workspace_id`; `workspace_members` tem
--     `user_id` (nulo enquanto o convite nao e aceito).
--
-- Nada aqui apaga dado. O administrador NAO le o segredo: a funcao devolve se o
-- fator esta ativo e quando foi verificado; o segredo e os codigos de recuperacao
-- continuam invisiveis a todos, inclusive a ele.
--
-- Volta: docs/db/voltas/20261230100000_administrador_ve_e_apaga_segundo_fator.sql

BEGIN;

-- ── 1. Leitura: quem administra o espaco ve se a pessoa tem o fator ativo ────

CREATE OR REPLACE FUNCTION public.get_workspace_2fa_status(_workspace_id uuid)
RETURNS TABLE (
  user_id uuid,
  email text,
  role text,
  enabled boolean,
  last_verified_at timestamptz,
  configured_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'get_workspace_2fa_status exige sessao autenticada'
      USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_workspace_admin(auth.uid(), _workspace_id) THEN
    RAISE EXCEPTION 'get_workspace_2fa_status exige administrador do espaco'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    wm.user_id,
    wm.email,
    wm.role::text,
    COALESCE(t.enabled, false),
    t.last_verified_at,
    t.created_at
  FROM public.workspace_members AS wm
  LEFT JOIN public.user_2fa AS t ON t.user_id = wm.user_id
  WHERE wm.workspace_id = _workspace_id
  ORDER BY COALESCE(t.enabled, false) ASC, wm.email NULLS LAST;
END;
$fn$;

-- ── 2. Apagar a inscricao: aparelho perdido, segunda via do QR ───────────────
-- Apaga so a linha de `user_2fa` da pessoa e as provas de sessao dela (quando a
-- 20261230120000 ja estiver aplicada). Nao toca em `user_roles`: o papel nao e
-- castigo do fator, e a proxima entrada pede o cadastro de novo.
-- Guardas (a) e (b): um 'admin' comum nao apaga o fator do dono do espaco nem o de
-- quem e dono/administrador de outro espaco que ele nao administra.
CREATE OR REPLACE FUNCTION public.reset_user_2fa(_workspace_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'reset_user_2fa exige sessao autenticada'
      USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_workspace_admin(auth.uid(), _workspace_id) THEN
    RAISE EXCEPTION 'reset_user_2fa exige administrador do espaco'
      USING ERRCODE = '42501';
  END IF;
  -- Ser administrador de OUTRO espaco nao da poder sobre esta pessoa.
  IF NOT EXISTS (
    SELECT 1
    FROM public.workspace_members AS wm
    WHERE wm.workspace_id = _workspace_id
      AND wm.user_id = _user_id
  ) THEN
    RAISE EXCEPTION 'a pessoa nao e membro deste espaco'
      USING ERRCODE = '42501';
  END IF;
  IF _user_id = auth.uid() THEN
    RAISE EXCEPTION 'para apagar o proprio segundo fator use disable_my_2fa'
      USING ERRCODE = '22023';
  END IF;

  -- (a) O dono DESTE espaco so perde o segundo fator pelo proprio dono. Sem isto, um
  -- 'admin' comum apaga o fator do dono e, com a 20261230120000, o dono fica sem o
  -- poder de administrar (a sessao dele deixa de provar o fator) ate recadastrar.
  IF (
    EXISTS (SELECT 1 FROM public.workspaces AS w
             WHERE w.id = _workspace_id AND w.owner_id = _user_id)
    OR EXISTS (SELECT 1 FROM public.workspace_members AS wm
                WHERE wm.workspace_id = _workspace_id AND wm.user_id = _user_id
                  AND wm.role = 'owner')
  ) AND NOT EXISTS (
    SELECT 1 FROM public.workspaces AS w
     WHERE w.id = _workspace_id AND w.owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'o dono do espaco so pode ser desprotegido pelo proprio dono'
      USING ERRCODE = '42501';
  END IF;

  -- (b) `user_2fa` tem uma linha por pessoa, valendo em todos os espacos: recusa
  -- quando o alvo e dono ou administrador de outro espaco que quem chama nao
  -- administra. Esses casos ficam com o suporte, pelo servidor.
  IF EXISTS (
    SELECT 1 FROM public.workspace_members AS o
     WHERE o.user_id = _user_id AND o.workspace_id <> _workspace_id
       AND o.role IN ('owner', 'admin')
       AND NOT public.is_workspace_admin(auth.uid(), o.workspace_id)
  ) OR EXISTS (
    SELECT 1 FROM public.workspaces AS w
     WHERE w.owner_id = _user_id AND w.id <> _workspace_id
       AND NOT public.is_workspace_admin(auth.uid(), w.id)
  ) THEN
    RAISE EXCEPTION 'o alvo administra outro espaco'
      USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.user_2fa WHERE user_2fa.user_id = _user_id;
  -- Com a 20261230120000 ja aplicada, apaga tambem as provas de sessao do alvo:
  -- sem o fator, uma prova antiga nao pode continuar valendo. Se a tabela ainda
  -- nao existe (retirada daquela mudanca), nao ha o que apagar.
  IF to_regclass('internal.mfa_sessao_verificada') IS NOT NULL THEN
    EXECUTE 'DELETE FROM internal.mfa_sessao_verificada WHERE user_id = $1' USING _user_id;
  END IF;
  RETURN true;
END;
$fn$;

REVOKE EXECUTE ON FUNCTION public.get_workspace_2fa_status(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reset_user_2fa(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_workspace_2fa_status(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reset_user_2fa(uuid, uuid) TO authenticated, service_role;

COMMIT;