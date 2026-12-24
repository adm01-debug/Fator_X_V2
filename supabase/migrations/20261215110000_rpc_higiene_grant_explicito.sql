-- RESSALVA DO COORDENADOR NA #522: EXECUTE explicito nas RPCs da higiene.
--
-- A ressalva foi "falta REVOKE de anon/PUBLIC". Conferido no catalogo das
-- migrations, a revogacao ja existe e cobre estas seis funcoes:
--
--   * 20261129013000_anon_sem_execute_em_funcoes.sql revogou EXECUTE de anon e
--     de PUBLIC em TODA funcao de public onde anon podia executar (88 RPCs
--     medidas no catalogo de producao) e devolveu o grant a authenticated.
--   * A mesma migration ligou o estrutural
--     `ALTER DEFAULT PRIVILEGES ... REVOKE EXECUTE ON FUNCTIONS FROM anon, PUBLIC`,
--     entao funcao criada depois nasce sem anon.
--   * 20261215100000_higiene_rpc_sem_dono.sql usa CREATE OR REPLACE, que
--     PRESERVA os privilegios da funcao: recriar o corpo nao reabre anon.
--
-- O que faltava de verdade era o contrato explicito. Hoje o acesso de
-- authenticated depende de heranca (funcao nasce com EXECUTE para PUBLIC e o
-- REVOKE de 2026-11-29 so tirou de anon/PUBLIC depois de gravar o grant). Se
-- esse grant implicito se perder (restore, ALTER DEFAULT PRIVILEGES futuro), o
-- front perde a RPC com 42501 e o erro nao aparece no codigo.
--
-- Esta migration entao:
--   1. fixa o grant explicito em authenticated e service_role;
--   2. reafirma o REVOKE de PUBLIC e anon (idempotente);
--   3. FALHA ALTO se o ambiente estiver divergente (anon executando, ou
--      authenticated/service_role sem acesso) em vez de seguir calado.
--
-- Reverter: reaplicar `GRANT EXECUTE ... TO authenticated, service_role` caso
-- algum ambiente fique sem acesso. Nao ha perda de dado.

BEGIN;

-- ── 1. REVOKE reafirmado + grant explicito ──────────────────────────────────
REVOKE EXECUTE ON FUNCTION public.vault_create_credential(text, text) FROM PUBLIC, anon;
<<<<<<< HEAD

REVOKE EXECUTE ON FUNCTION public.vault_read_credential(text) FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.vault_update_credential(text, text) FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.search_context_l0(text, uuid, integer) FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.learn_agent_skill(uuid, text, text, text, uuid, uuid, uuid) FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.create_api_key_bcrypt(uuid, text, text[], uuid, uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.vault_create_credential(text, text) TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.vault_read_credential(text) TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.vault_update_credential(text, text) TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.search_context_l0(text, uuid, integer) TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.learn_agent_skill(uuid, text, text, text, uuid, uuid, uuid) TO authenticated, service_role;

=======
REVOKE EXECUTE ON FUNCTION public.vault_read_credential(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.vault_update_credential(text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.search_context_l0(text, uuid, integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.learn_agent_skill(uuid, text, text, text, uuid, uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.create_api_key_bcrypt(uuid, text, text[], uuid, uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.vault_create_credential(text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vault_read_credential(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vault_update_credential(text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.search_context_l0(text, uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.learn_agent_skill(uuid, text, text, text, uuid, uuid, uuid) TO authenticated, service_role;
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
GRANT EXECUTE ON FUNCTION public.create_api_key_bcrypt(uuid, text, text[], uuid, uuid) TO authenticated, service_role;

-- ── 2. Guard: o ambiente tem que estar exatamente neste contrato ────────────
-- Sem isto, um ambiente restaurado ou com ALTER DEFAULT PRIVILEGES divergente
-- passaria a migration em silencio e quebraria o front depois.
DO $$
DECLARE
  v_sig text;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public.vault_create_credential(text, text)',
    'public.vault_read_credential(text)',
    'public.vault_update_credential(text, text)',
    'public.search_context_l0(text, uuid, integer)',
    'public.learn_agent_skill(uuid, text, text, text, uuid, uuid, uuid)',
    'public.create_api_key_bcrypt(uuid, text, text[], uuid, uuid)'
  ]
  LOOP
    IF to_regprocedure(v_sig) IS NULL THEN
      RAISE EXCEPTION 'funcao esperada nao existe: %', v_sig;
    END IF;
    IF has_function_privilege('anon', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'anon ainda executa %', v_sig;
    END IF;
    IF NOT has_function_privilege('authenticated', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'authenticated perdeu o acesso a %', v_sig;
    END IF;
    IF NOT has_function_privilege('service_role', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'service_role perdeu o acesso a %', v_sig;
    END IF;
  END LOOP;
END $$;

<<<<<<< HEAD
COMMIT;
=======
COMMIT;
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
