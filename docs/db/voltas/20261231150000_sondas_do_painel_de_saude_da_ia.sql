-- VOLTA de 20261231150000_sondas_do_painel_de_saude_da_ia.sql
-- Desfaz, na ordem inversa: agendamento, funcao e as sondas que a migration semeou.
-- As sondas sao removidas pelo par (workspace, target): uma sonda criada a mao para o
-- mesmo alvo depois da migration nao e distinguivel e sai junto, por isso confira a
-- contagem antes se o painel ja estiver em uso.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      PERFORM cron.unschedule('sondas-do-painel-de-saude');
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;
END
$$;

DROP FUNCTION IF EXISTS public.synthetic_runner_cron();

DELETE FROM public.synthetic_checks sc
WHERE sc.target IN ('llm-gateway', 'agent-workflow-runner');