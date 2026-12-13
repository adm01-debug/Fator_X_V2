-- Cadastro de uma pessoa nova (como o GoTrue faz: INSERT em auth.users dispara on_auth_user_created)
-- e o que ela consegue fazer em seguida. Cada caso roda como `authenticated` com o sub do ator e é
-- desfeito (subtransação abortada de propósito), exceto o cadastro e o convite, que fazem parte do fluxo.
-- Resultado: true/false/valor = retorno; ok:N = comando aceito, N linhas; negado = RLS ou checagem recusou.
CREATE OR REPLACE FUNCTION pg_temp.t_case(_uid uuid, _sql text) RETURNS text
LANGUAGE plpgsql AS $f$
DECLARE
  v_out text;
  v_n bigint;
BEGIN
  BEGIN
    PERFORM set_config('request.jwt.claim.sub', _uid::text, true);
    PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    IF _sql ~* '^\s*select' THEN
      EXECUTE _sql INTO v_out;
    ELSE
      EXECUTE _sql;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_out := 'ok:' || v_n;
    END IF;
    RAISE EXCEPTION USING ERRCODE = 'P0099', MESSAGE = coalesce(v_out, 'null');
  EXCEPTION
    WHEN SQLSTATE 'P0099' THEN RETURN SQLERRM;
    WHEN insufficient_privilege THEN RETURN 'negado';
    WHEN raise_exception THEN RETURN CASE WHEN SQLERRM LIKE 'forbidden%' THEN 'negado' ELSE 'erro P0001' END;
    WHEN OTHERS THEN RETURN 'erro ' || SQLSTATE;
  END;
END
$f$;

-- Cadastro novo (e-mail fixo por execução; o id vem do banco).
CREATE TEMP TABLE novo AS
WITH u AS (
  INSERT INTO auth.users (email) VALUES ('novo-' || :'rodada' || '@x.test') RETURNING id, email
) SELECT id, email FROM u;
GRANT SELECT ON novo TO authenticated;

CREATE TEMP TABLE ctx AS
SELECT (SELECT id FROM novo) AS n,
       (SELECT email FROM novo) AS n_email,
       '00000000-0000-0000-0000-0000000000a1'::uuid AS adm,
       '00000000-0000-0000-0000-0000000000e1'::uuid AS edt,
       (SELECT id FROM public.workspaces WHERE owner_id = '00000000-0000-0000-0000-0000000000a1') AS w1;

GRANT SELECT ON ctx TO authenticated;

CREATE TEMP TABLE res (ord int, caso text, r text);

-- 1-4: o que o cadastro sozinho deu à pessoa nova (lido como postgres, sem RLS).
INSERT INTO res SELECT 1, 'cadastro: workspaces proprios', count(*)::text
  FROM public.workspaces, ctx WHERE owner_id = ctx.n;
INSERT INTO res SELECT 2, 'cadastro: papeis em workspace_members', coalesce(string_agg(role, ',' ORDER BY role), 'nenhum')
  FROM public.workspace_members, ctx WHERE user_id = ctx.n;
INSERT INTO res SELECT 3, 'cadastro: papeis em user_roles', coalesce(string_agg(role_key, ',' ORDER BY role_key), 'nenhum')
  FROM public.user_roles, ctx WHERE user_id = ctx.n;
INSERT INTO res SELECT 4, 'cadastro: admin de algum workspace',
  pg_temp.t_case(ctx.n, 'SELECT coalesce(bool_or(public.is_workspace_admin(auth.uid(), w.id)), false)::text FROM public.workspaces w')
  FROM ctx;

-- 5-7: a pessoa nova tentando se dar poder.
INSERT INTO res SELECT 5, 'novo: cria workspace pela API',
  pg_temp.t_case(ctx.n, format($q$INSERT INTO public.workspaces (name, owner_id) VALUES ('meu', %L)$q$, ctx.n)) FROM ctx;
INSERT INTO res SELECT 6, 'novo: entra como admin no W1',
  pg_temp.t_case(ctx.n, format($q$INSERT INTO public.workspace_members (workspace_id, user_id, role) VALUES (%L, %L, 'admin')$q$, ctx.w1, ctx.n)) FROM ctx;
INSERT INTO res SELECT 7, 'novo: convida a si mesmo como admin no W1',
  pg_temp.t_case(ctx.n, format($q$SELECT public.invite_workspace_member(%L, %L, 'admin')::text$q$, ctx.w1, ctx.n_email)) FROM ctx;

-- 8: editor (não admin) tenta convidar a pessoa nova.
INSERT INTO res SELECT 8, 'editor: convida o novo no W1',
  pg_temp.t_case(ctx.edt, format($q$SELECT public.invite_workspace_member(%L, %L)::text$q$, ctx.w1, ctx.n_email)) FROM ctx;

-- 9: concessão pelo admin (fica gravada: é o caminho oficial de entrada).
\o /dev/null
SELECT set_config('request.jwt.claim.sub', (SELECT adm::text FROM ctx), false),
       set_config('request.jwt.claim.role', 'authenticated', false);
SET ROLE authenticated;
SELECT public.invite_workspace_member((SELECT w1 FROM ctx), (SELECT n_email FROM ctx)) IS NOT NULL AS convidado;
RESET ROLE;
\o
INSERT INTO res SELECT 9, 'admin: convida o novo (papel padrao)', role
  FROM public.workspace_members, ctx WHERE user_id = ctx.n AND workspace_id = ctx.w1;

-- 10-13: depois do convite.
INSERT INTO res SELECT 10, 'novo convidado: admin do W1',
  pg_temp.t_case(ctx.n, format($q$SELECT public.is_workspace_admin(auth.uid(), %L)::text$q$, ctx.w1)) FROM ctx;
INSERT INTO res SELECT 11, 'novo convidado: se promove a admin',
  pg_temp.t_case(ctx.n, format($q$UPDATE public.workspace_members SET role = 'admin' WHERE workspace_id = %L AND user_id = %L$q$, ctx.w1, ctx.n)) FROM ctx;
INSERT INTO res SELECT 12, 'editor: promove o novo a admin',
  pg_temp.t_case(ctx.edt, format($q$UPDATE public.workspace_members SET role = 'admin' WHERE workspace_id = %L AND user_id = %L$q$, ctx.w1, ctx.n)) FROM ctx;
INSERT INTO res SELECT 13, 'admin: promove o novo a admin',
  pg_temp.t_case(ctx.adm, format($q$UPDATE public.workspace_members SET role = 'admin' WHERE workspace_id = %L AND user_id = %L$q$, ctx.w1, ctx.n)) FROM ctx;

-- 14: quem já existia continua admin do próprio workspace.
INSERT INTO res SELECT 14, 'admin existente: admin do W1',
  pg_temp.t_case(ctx.adm, format($q$SELECT public.is_workspace_admin(auth.uid(), %L)::text$q$, ctx.w1)) FROM ctx;

SELECT caso, r AS resultado FROM res ORDER BY ord;
