-- Volta da 20261230100000_administrador_ve_e_apaga_segundo_fator.sql.
-- As duas funcoes nasceram nessa mudanca: apaga-las devolve o banco ao estado
-- anterior. Nao ha dado a restaurar (nada foi alterado em `user_2fa`).
-- As guardas (a) e (b) do `reset_user_2fa` e o apagamento das provas de sessao do
-- alvo tambem nasceram nessa mudanca: vao embora junto com a funcao.
-- Depois de rodar isto, a tela Equipe volta a nao conseguir ler nem apagar o
-- segundo fator de outra pessoa.

BEGIN;

DROP FUNCTION IF EXISTS public.reset_user_2fa(uuid, uuid);
DROP FUNCTION IF EXISTS public.get_workspace_2fa_status(uuid);

COMMIT;