-- VOLTA da 20261229030000_crm_tarefas.sql. Nao e migration: rodar a mao, com o dono.
-- Cria a tabela `crm_tasks`, a funcao de carimbo de conclusao, os gatilhos, os indices e as
-- permissoes. Nada e apagado: derrubar a tabela leva junto as tarefas que o agente criar.
--
-- Antes de usar: confira se ha tarefas vivas. Se houver, arquive-as em `crm_activities`
-- (activity_type = 'task') ou copie para fora antes de derrubar a tabela.
--
--   SELECT count(*) FROM public.crm_tasks WHERE deleted_at IS NULL;
BEGIN;

-- Recusa quando ha tarefa viva: sem isso a volta apagaria trabalho sem volta.
DO $volta$
DECLARE
  vivas bigint;
BEGIN
  SELECT count(*) INTO vivas FROM public.crm_tasks WHERE deleted_at IS NULL;
  IF vivas > 0 THEN
    RAISE EXCEPTION 'crm_tasks tem % tarefas vivas: arquive antes de rodar a volta (ver cabecalho)', vivas;
  END IF;
END;
$volta$;

DROP TRIGGER IF EXISTS crm_tasks_marca_conclusao ON public.crm_tasks;
DROP TRIGGER IF EXISTS crm_tasks_updated_at ON public.crm_tasks;
DROP FUNCTION IF EXISTS public.crm_tasks_marca_conclusao();
DROP TABLE IF EXISTS public.crm_tasks;

COMMIT;