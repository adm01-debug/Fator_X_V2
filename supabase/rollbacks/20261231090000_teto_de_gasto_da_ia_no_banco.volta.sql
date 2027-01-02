-- Volta de 20261231090000_teto_de_gasto_da_ia_no_banco.sql (recado 11658 do mural).
--
-- Desfaz o que a migration criou: a tabela `ia_reserva_gasto` e as cinco funções
-- (`ia_gasto_total`, `ia_reservas_em_aberto`, `ia_reservar_gasto`, `ia_liberar_gasto`, `ia_confirmar_gasto`).
-- Nada mais no banco é tocado — nenhuma outra tabela, coluna, política ou trigger foi alterada.
--
-- Recusa (com mensagem) quando há reserva em aberto: alguém pode estar no meio de uma chamada de modelo
-- agora, e apagar a reserva calada reabriria o furo que a migration fechou. Resolva com `ROLLBACK`.
--
-- ATENÇÃO: esta é só a parte de banco. O código da #786 (`llm-gateway` chamando as RPCs) não é desfeito
-- por aqui — sem as funções, o gateway recusa por `teto_gasto_nao_medido` (falha fechada, não gasta).
-- Para voltar por completo, o deploy do gateway tem de ser refeito para a versão anterior antes disto.
--
-- Ordem: funções primeiro (a tabela ainda existe), tabela depois.
\set ON_ERROR_STOP on

BEGIN;

-- `EXECUTE` porque sem a tabela um `SELECT ... FROM ia_reserva_gasto` no corpo PL/pgSQL nem compila:
-- assim a segunda execucao (idempotente) passa em vez de quebrar.
DO $g$
DECLARE
  v_total BIGINT;
BEGIN
  IF to_regclass('public.ia_reserva_gasto') IS NOT NULL THEN
    -- So conta reserva VIGENTE: vencida ja nao segura o teto do gateway novo e, se o gateway ja voltou a
    -- versao anterior, ninguem mais a limpa — ela travaria a volta para sempre (recado 11947).
    EXECUTE 'SELECT count(*) FROM public.ia_reserva_gasto WHERE expira_em > now()' INTO v_total;
    IF v_total > 0 THEN
      RAISE EXCEPTION
        'Volta recusada: ia_reserva_gasto tem % reserva(s) em aberto. Aguarde as chamadas em andamento terminarem (validade de 120s) e rode de novo.',
        v_total;
    END IF;
  END IF;
END
$g$;

DROP FUNCTION IF EXISTS public.ia_confirmar_gasto(uuid, numeric);
DROP FUNCTION IF EXISTS public.ia_liberar_gasto(uuid);
DROP FUNCTION IF EXISTS public.ia_reservar_gasto(numeric, numeric, text, uuid, integer);
DROP FUNCTION IF EXISTS public.ia_reservas_em_aberto();
DROP FUNCTION IF EXISTS public.ia_gasto_total();

DROP TABLE IF EXISTS public.ia_reserva_gasto;

COMMIT;
