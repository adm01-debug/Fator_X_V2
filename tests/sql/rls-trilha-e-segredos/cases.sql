-- Prova o que a suíte viva (tests/rls/personas.test.ts) deixou de provar em produção para não sujar a
-- trilha, e as duas premissas em que ela passou a se apoiar: escrita recusada por NOT NULL só acontece
-- DEPOIS de a RLS aceitar, e escrita da service_role não deixa linha na trilha.
-- Cada caso roda no papel do ator e é desfeito. Coluna `trilha` = linhas novas em audit_log_v2.
CREATE OR REPLACE FUNCTION pg_temp.t_case(_papel text, _uid uuid, _sql text) RETURNS text
LANGUAGE plpgsql AS $f$
DECLARE
  v_out text;
  v_n bigint;
  v_trilha text;
BEGIN
  BEGIN
    PERFORM set_config('request.jwt.claim.sub', coalesce(_uid::text, ''), true);
    PERFORM set_config('request.jwt.claim.role', _papel, true);
    EXECUTE format('SET LOCAL ROLE %I', _papel);
    IF _sql ~* '^\s*select' THEN
      EXECUTE _sql INTO v_out;
      v_out := coalesce(v_out, 'null');
    ELSE
      EXECUTE _sql;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_out := 'ok:' || v_n;
    END IF;
    RESET ROLE;
    SELECT coalesce(string_agg(action || '/' || entity_type || CASE WHEN user_id = _uid THEN '/autor' ELSE '/sem autor' END, ','), 'nada')
      INTO v_trilha FROM public.audit_log_v2;
    RAISE EXCEPTION USING ERRCODE = 'P0099', MESSAGE = v_out || ' | ' || v_trilha;
  EXCEPTION
    WHEN SQLSTATE 'P0099' THEN RETURN SQLERRM;
    WHEN insufficient_privilege THEN RETURN 'negado | nada';
    WHEN OTHERS THEN RETURN 'erro ' || SQLSTATE || ' | nada';
  END;
END
$f$;

\set alice '\'00000000-0000-0000-0000-0000000000a1\''
\set bob '\'00000000-0000-0000-0000-0000000000b1\''
SELECT caso, split_part(r, ' | ', 1) AS resultado, split_part(r, ' | ', 2) AS trilha FROM (VALUES
  (1, 'alice: log_audit_entry grava a linha com autor', pg_temp.t_case('authenticated', :alice,
    $$SELECT public.log_audit_entry('teste.rpc', 'teste', NULL, '{}')::text$$)),
  (2, 'alice: log_audit_entry sem entity_type', pg_temp.t_case('authenticated', :alice,
    $$SELECT public.log_audit_entry('teste.rpc', NULL, NULL, '{}')::text$$)),
  (3, 'anon: log_audit_entry', pg_temp.t_case('anon', NULL,
    $$SELECT public.log_audit_entry('teste.rpc', 'teste', NULL, '{}')::text$$)),
  (4, 'alice: INSERT direto na trilha', pg_temp.t_case('authenticated', :alice,
    $$INSERT INTO public.audit_log_v2 (action, resource_type) VALUES ('x', 'x')$$)),
  (5, 'alice: cria agente proprio', pg_temp.t_case('authenticated', :alice,
    $$INSERT INTO public.agents (name, user_id) VALUES ('a', '00000000-0000-0000-0000-0000000000a1')$$)),
  (6, 'alice: agente proprio com name nulo', pg_temp.t_case('authenticated', :alice,
    $$INSERT INTO public.agents (name, user_id) VALUES (NULL, '00000000-0000-0000-0000-0000000000a1')$$)),
  (7, 'bob: agente em nome da alice com name nulo', pg_temp.t_case('authenticated', :bob,
    $$INSERT INTO public.agents (name, user_id) VALUES (NULL, '00000000-0000-0000-0000-0000000000a1')$$)),
  (8, 'service_role: cria agente da alice', pg_temp.t_case('service_role', NULL,
    $$INSERT INTO public.agents (name, user_id) VALUES ('a', '00000000-0000-0000-0000-0000000000a1')$$)),
  (9, 'service_role: grava segredo', pg_temp.t_case('service_role', NULL,
    $$INSERT INTO public.workspace_secrets (key_name, key_value) VALUES ('k', 'v')$$)),
  (10, 'alice: le o proprio segredo', pg_temp.t_case('authenticated', :alice,
    $$SELECT count(*)::text FROM public.workspace_secrets$$)),
  (11, 'bob: le segredo da alice', pg_temp.t_case('authenticated', :bob,
    $$SELECT count(*)::text FROM public.workspace_secrets$$)),
  (12, 'alice: get_masked_secrets', pg_temp.t_case('authenticated', :alice,
    $$SELECT string_agg(key_name || '=' || masked_value, ',') FROM public.get_masked_secrets('00000000-0000-0000-0000-00000000a001')$$)),
  (13, 'bob: get_masked_secrets da alice', pg_temp.t_case('authenticated', :bob,
    $$SELECT string_agg(key_name || '=' || masked_value, ',') FROM public.get_masked_secrets('00000000-0000-0000-0000-00000000a001')$$))
) AS c(ord, caso, r) ORDER BY ord;
